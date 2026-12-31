from datetime import date

import pytest

import utils.blog_generator as generator
from utils.wiki_fact_extractor import (
    clean_wiki_markdown_text,
    extract_local_wiki_sections,
    resolve_verified_wiki_url,
)


def test_extract_local_wiki_sections_parses_real_country_markdown():
    for country in ("Poland", "Bosnia and Herzegovina"):
        result = extract_local_wiki_sections(country)
        assert result["sections"], f"Expected parsed sections for {country}"
        assert result["headings"], f"Expected headings for {country}"
        assert "Etymology" in result["headings"]
        assert "Geography" in result["headings"]
        assert "[SECTION:" in result["context_text"]
        # Infobox table lines and boilerplate should be stripped
        assert "!Page semi-protected" not in result["context_text"]
        assert "From Wikipedia, the free encyclopedia" not in result["context_text"]
        assert "\n| --- |" not in result["context_text"]


def test_clean_wiki_markdown_text_preserves_citation_needed_and_strips_numeric_refs():
    raw = (
        "Coordinates: 52°N 20°E\n"
        "!Page semi-protected\n"
        "From Wikipedia, the free encyclopedia\n"
        '"Polska" redirect here. For other uses, see Polska.\n'
        "| Header | Value |\n"
        "| --- | --- |\n"
        "Malbork Castle is the largest castle in the world by land area [1][2] and a UNESCO site.\n"
        r"An unverified ancient legend claims something dramatic \[citation needed\].\n"
    )
    cleaned = clean_wiki_markdown_text(raw)
    assert "Coordinates:" not in cleaned
    assert "!Page semi-protected" not in cleaned
    assert "From Wikipedia" not in cleaned
    assert "redirect here" not in cleaned
    assert "| Header |" not in cleaned
    assert "[1]" not in cleaned
    assert "[2]" not in cleaned
    assert "Malbork Castle is the largest castle in the world by land area" in cleaned
    assert "[citation needed]" in cleaned


def test_resolve_verified_wiki_url_handles_anchors_and_rejects_unsafe_urls():
    base = "https://en.wikipedia.org/wiki/Poland"
    headings = ["Etymology", "Geography", "Polish–Lithuanian Commonwealth"]

    assert resolve_verified_wiki_url(base, "Etymology", headings) == f"{base}#Etymology"
    assert resolve_verified_wiki_url(base, "etymology", headings) == f"{base}#Etymology"
    assert resolve_verified_wiki_url(base, "Lead", headings) == base
    assert resolve_verified_wiki_url(base, "Lead Summary", headings) == base
    # Unknown section falls back cleanly to canonical base article URL
    assert resolve_verified_wiki_url(base, "Invented Section", headings) == base
    # Non-Wikipedia or unsafe URLs rejected
    assert resolve_verified_wiki_url("https://example.com/wiki/Poland", "Etymology", headings) is None
    assert resolve_verified_wiki_url("javascript:alert(1)", "Etymology", headings) is None
    assert resolve_verified_wiki_url("https://user:pass@en.wikipedia.org/wiki/Poland", "Etymology", headings) is None
    assert resolve_verified_wiki_url(None, "Etymology", headings) is None


@pytest.mark.anyio
async def test_generate_blog_content_ai_keeps_up_to_five_verified_wiki_facts_without_quiz(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "disposable-offline-fixture")
    monkeypatch.setattr(
        generator,
        "get_country_sqlite_facts",
        lambda _: {
            "capital": "Warsaw",
            "continent": "Europe",
            "region": "Central Europe",
            "borders": "Germany",
            "area_km2": "312,696 km²",
            "water_access": "Baltic Sea",
        },
    )

    mock_response = {
        "title": "Poland: Castle Records — And Bison Forests",
        "subtitle": "From the world's largest brick castle to Europe's wild bison comeback.",
        "summary": "Poland challenged players with Central European borders and a Baltic coast.",
        "editorial_body": "Players narrowed Poland down quickly by checking European borders.\n\nPoland stretches from the Baltic Sea to the Carpathians.",
        "fun_facts": [
            {
                "title": "Name Rooted in Fields",
                "category": "Name Origin",
                "description": "Poland's name derives from the West Slavic Polans tribe, whose name means people living in open fields.",
                "wiki_section": "Etymology",
                "wiki_url": "https://evil.example.com/spoofed",
            },
            {
                "title": "World's Largest Brick Castle",
                "category": "Culture & Oddities",
                "description": "Poland is home to Malbork Castle, the largest castle in the world measured by land area.",
                "wiki_section": "Tourism",
            },
            {
                "title": "Wild Bison Stronghold",
                "category": "Nature & Wildlife",
                "description": "Poland's Białowieża Forest shelters Europe's largest free-roaming herd of European bison.",
                "wiki_section": "Biodiversity",
            },
            {
                "title": "Only EU Recession Dodger",
                "category": "History",
                "description": "Poland was the only European economy to avoid the recession of 2008.",
                "wiki_section": "Unknown Section",
            },
            {
                "title": "Compact Central Hub",
                "category": "Geography",
                "description": "Poland's flat Northern European Plain helped shape shifting historical frontiers.",
                "wiki_section": "Geography",
            },
            {
                "title": "Extra Sixth Fact",
                "category": "Science & Records",
                "description": "Poland should trim lists down to five facts max.",
                "wiki_section": "Geography",
            },
        ],
    }

    monkeypatch.setattr(generator, "_call_gemini_api", lambda *args: mock_response)

    wiki_sections = {
        "headings": ["Etymology", "Tourism", "Biodiversity", "Geography"],
        "context_text": "[SECTION: Etymology]\nPoland's name derives from the Polans.",
        "has_citation_needed": False,
    }
    wiki_summary = {
        "title": "Poland",
        "canonical_url": "https://en.wikipedia.org/wiki/Poland",
        "extract": "Poland is a country in Central Europe.",
        "description": "Country in Central Europe",
    }

    article = await generator.generate_blog_content_ai(
        "Poland",
        [],
        date(2026, 9, 19),
        wiki_sections=wiki_sections,
        wiki_summary=wiki_summary,
    )

    assert article["ai_assisted"] is True
    assert "quiz" not in article["deduction_masterclass"]
    assert "—" not in article["title"] and "–" not in article["title"]
    assert len(article["fun_facts"]) == 5
    # Spoofed LLM URL must be replaced by deterministic verified anchor URL
    assert article["fun_facts"][0]["wiki_url"] == "https://en.wikipedia.org/wiki/Poland#Etymology"
    assert article["fun_facts"][1]["wiki_url"] == "https://en.wikipedia.org/wiki/Poland#Tourism"
    # Unknown section falls back cleanly to canonical article URL
    assert article["fun_facts"][3]["wiki_url"] == "https://en.wikipedia.org/wiki/Poland"
    # Direct generate_blog_content_ai still leaves source_links empty (invariant for test_blog.py)
    assert article["source_links"] == []
