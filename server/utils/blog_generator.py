import asyncio
import json
import logging
import os
import re
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path
import sqlite3
from typing import Any, Dict, List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession
from pydantic import ValidationError
from schemas.blog import BlogPostUpdate, BlogSourceLink
from db.models.blog import DailyBlogPost
from db.models.fragment import CountryFragment
from db.models.countrydle import CountrydleDay, CountrydleQuestion

logger = logging.getLogger(__name__)

PRIMARY_MODEL = os.getenv("BLOG_GENERATOR_MODEL", "gemini-flash-latest")
FALLBACK_MODEL = os.getenv("BLOG_FALLBACK_MODEL", "gemini-2.5-flash-lite")
_CITATION_NEEDED = re.compile(r"\[\s*citation\s*needed\s*\]", re.IGNORECASE)


def generate_slug(post_date: date, country_name: str) -> str:
    clean_name = re.sub(r"[^a-zA-Z0-9]+", "-", country_name.strip().lower()).strip("-")
    return f"{post_date.isoformat()}-{clean_name}"

def deduplicate_border_names(borders: List[str]) -> List[str]:
    """Deduplicate canonical country names and aliases for human display."""
    canonical_aliases = {
        "dr congo": "Democratic Republic of the Congo",
        "democratic republic of the congo": "Democratic Republic of the Congo",
        "czech republic": "Czechia",
        "czechia": "Czechia",
        "usa": "United States",
        "united states": "United States",
        "uk": "United Kingdom",
        "united kingdom": "United Kingdom",
    }
    seen = set()
    result = []
    for b in borders:
        clean = b.strip()
        canonical = canonical_aliases.get(clean.lower(), clean)
        canon_key = canonical.lower()
        if canon_key not in seen:
            seen.add(canon_key)
            result.append(canonical)
    return sorted(result)

def get_country_sqlite_facts(country_name: str) -> Dict[str, Any]:
    base = Path(__file__).resolve().parent.parent
    data_dir = base / "data" if (base / "data").exists() else base.parent / "data"
    facts_db = data_dir / "country_facts.sqlite"
    if not facts_db.exists():
        return {}
    try:
        conn = sqlite3.connect(f"{facts_db.resolve().as_uri()}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM countries WHERE app_country_name = ? LIMIT 1", (country_name,)).fetchone()
        if not row:
            conn.close()
            return {}
        c_id = row["id"]
        raw_borders = [r[0] for r in conn.execute("SELECT border_country_name FROM country_borders WHERE country_id = ?", (c_id,)).fetchall()]
        borders = deduplicate_border_names(raw_borders)
        water = [r[0] for r in conn.execute("SELECT water_body FROM country_water_access WHERE country_id = ?", (c_id,)).fetchall()]
        languages = [r[0] for r in conn.execute("SELECT language_name FROM country_languages WHERE country_id = ?", (c_id,)).fetchall()]
        continents = [r[0] for r in conn.execute("SELECT continent FROM country_continents WHERE country_id = ?", (c_id,)).fetchall()]
        conn.close()
        return {
            "capital": row["capital"] or "N/A",
            "population": f"{row['population']:,}" if row["population"] else "N/A",
            "area_km2": f"{int(row['area_km2']):,} km²" if row["area_km2"] else "N/A",
            "continent": ", ".join(continents) or row["region"] or "N/A",
            "region": row["subregion"] or row["region"] or "N/A",
            "water_access": ", ".join(water) if water else "N/A",
            "borders": ", ".join(borders) if borders else "N/A",
            "languages": ", ".join(languages) if languages else "N/A",
            "driving_side": row["driving_side"] or "Right",
        }
    except Exception:
        return {}

def get_deduction_steps(country_name: str, actual_questions: Optional[List[Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
    # This is a recap of logged play, not a hypothetical solution walkthrough.
    steps = []
    if actual_questions:
        seen = set()
        for q in actual_questions:
            q_clean = q['question'].strip()
            if country_name.lower() in q_clean.lower():
                continue
            if q_clean not in seen and len(steps) < 4:
                seen.add(q_clean)
                steps.append({
                    "step": len(steps) + 1,
                    "question": q["question"],
                    "answer": q["answer"],
                    "explanation": q["explanation"],
                })

    return steps


def get_curator_pro_tip(country_name: str, facts: Dict[str, Any]) -> str:
    return "Questions about region, borders, and access to water can help narrow the candidates."

def _call_gemini_api(model: str, prompt: str, api_key: str, timeout: int = 25) -> Dict[str, Any]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.netloc != "generativelanguage.googleapis.com":
        raise ValueError("Invalid Gemini API URL")
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.7,
        }
    })
    req = urllib.request.Request(
        url,
        data=payload.encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    # nosemgrep: python.lang.security.audit.dynamic-urllib-use-detected.dynamic-urllib-use-detected
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        res = json.loads(resp.read().decode("utf-8"))
        raw_text = res["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(raw_text)


def _strip_em_dashes_text(text: str, *, is_title: bool = False) -> str:
    """Replace em/en dashes with natural punctuation so generated copy stays clean."""
    if not text or ("—" not in text and "–" not in text):
        return text
    cleaned = text
    # Paired parenthetical dashes: "foo — bar — baz" -> "foo (bar) baz"
    cleaned = re.sub(r"\s*[—–]\s*([^—–\n]{2,120}?)\s*[—–]\s*", r" (\1) ", cleaned)
    if is_title:
        # In titles like "Countrydle Solution: France — City of Light" -> "...: France, City of Light"
        # or if no colon yet, "France — City of Light" -> "France: City of Light"
        def _replace_title_dash(match: re.Match[str]) -> str:
            before = cleaned[: match.start()]
            return ", " if ":" in before else ": "
        cleaned = re.sub(r"\s*[—–]\s*", _replace_title_dash, cleaned)
    else:
        cleaned = re.sub(r"\s*[—–]\s*", ", ", cleaned)
    cleaned = re.sub(r"\s+([,.;:!?])", r"\1", cleaned)
    cleaned = re.sub(r" {2,}", " ", cleaned)
    return cleaned.strip()


def _sanitize_em_dashes(value: Any, *, key: Optional[str] = None) -> Any:
    if isinstance(value, str):
        return _strip_em_dashes_text(value, is_title=(key == "title"))
    if isinstance(value, list):
        return [_sanitize_em_dashes(item) for item in value]
    if isinstance(value, dict):
        return {k: _sanitize_em_dashes(v, key=k) for k, v in value.items()}
    return value


def _validate_generated_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Apply the same editable-content contract as an editor before accepting output."""
    payload = _sanitize_em_dashes(payload)
    editable = {field: payload[field] for field in BlogPostUpdate.model_fields if field in payload}
    validated = BlogPostUpdate.model_validate(editable)
    return {**payload, **validated.model_dump(mode="json", exclude_unset=True)}


async def generate_blog_content_ai(
    country_name: str,
    wiki_fragments: List[str],
    post_date: date,
    actual_questions: Optional[List[Dict[str, Any]]] = None,
    player_summary: Optional[Dict[str, Any]] = None,
    *,
    wiki_sections: Optional[Dict[str, Any]] = None,
    wiki_summary: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY")
    country_facts = get_country_sqlite_facts(country_name)
    if not api_key:
        logger.warning("No GEMINI_API_KEY found, falling back to deterministic template.")
        return _generate_fallback_template(country_name, wiki_fragments, post_date, actual_questions, player_summary)

    facts_summary = f"""
- Capital: {country_facts.get('capital', 'N/A')}
- Continent & Region: {country_facts.get('continent', 'N/A')} ({country_facts.get('region', 'N/A')})
- Population: {country_facts.get('population', 'N/A')}
- Land Area: {country_facts.get('area_km2', 'N/A')}
- Coastline / Water Access: {country_facts.get('water_access', 'N/A')}
- Neighboring Borders: {country_facts.get('borders', 'N/A')}
- Driving Side: {country_facts.get('driving_side', 'N/A')}
- Languages in dataset (not necessarily official): {country_facts.get('languages', 'N/A')}
"""
    telemetry_summary = "No player telemetry recorded for this date yet."
    if player_summary and player_summary.get("total_players", 0) > 0:
        pitfalls = ", ".join(
            f"{p['guess']} ({p['count']}x)" for p in (player_summary.get("pitfalls") or [])[:4]
        ) or "None"
        telemetry_summary = (
            f"Challengers: {player_summary['total_players']} | "
            f"Solved: {player_summary.get('winners_count', 0)} ({player_summary.get('win_rate_pct', 0)}%) | "
            f"Avg questions to win: {player_summary.get('avg_questions_won', 0)} | "
            f"Top wrong guesses: {pitfalls}"
        )

    wiki_context_parts: List[str] = []
    if wiki_summary and wiki_summary.get("extract"):
        wiki_context_parts.append(f"[SECTION: Lead Summary]\n{wiki_summary['extract'][:1200]}")

    if wiki_sections and wiki_sections.get("context_text"):
        wiki_context_parts.append(wiki_sections["context_text"])
    else:
        clean_frags = []
        for frag in wiki_fragments:
            cleaned = frag.replace(r'\[', '[').replace(r'\]', ']').replace(r'\(', '(').replace(r'\)', ')').replace(r'\_', '_').replace(r'\*', '*').replace(r'\-', '-')
            cleaned = re.sub(r'\[\d+\]', '', cleaned)
            cleaned = cleaned.replace('\\', '').strip()
            if cleaned.startswith('|') and '---' in cleaned and len(cleaned) < 300:
                continue
            if len(cleaned) > 80:
                clean_frags.append(cleaned[:1000])
        if clean_frags:
            wiki_context_parts.append("\n\n".join(clean_frags[:15]))

    wiki_context = "\n\n".join(wiki_context_parts) if wiki_context_parts else "No additional Wikipedia context available."

    prompt = f"""You are the lead geography editor and game analyst for Countrydle.
Write a crisp, entertaining, zero-fluff daily recap for {country_name} ({post_date.strftime('%B %d, %Y')}).

Stored country data (already shown separately in the "Country at a Glance" card, do NOT repeat these as fun facts):
{facts_summary}

How players performed on this puzzle:
{telemetry_summary}

Wikipedia Sections & Excerpts:
{wiki_context}

Source excerpts can contain unresolved [citation needed] warnings. Do not use claims
marked with that warning as facts, and do not imply they have been independently verified.

STYLE RULES (ANTI-SLOP):
- Write like a sharp puzzle columnist, NOT generic AI travel prose.
- BANNED clichés: "nestled in", "rich tapestry", "vibrant mosaic", "testament to", "delve into", "in conclusion", "land of contrasts".
- Use concrete numbers, borders, seas, historical events, and player misguesses.

TASK: Return a single raw JSON object with:
1. "title": Punchy headline (e.g. "{country_name}: [Sharp Hook or Puzzle Twist]").
2. "subtitle": 1 crisp sentence teasing what made {country_name} tricky or fun to deduce.
3. "summary": 2 sentences summarizing the puzzle and how players handled it.
4. "editorial_body": A single JSON string (NOT a list) containing 2 tight, engaging paragraphs separated by \n\n:
   - Paragraph 1: How players fared (cite the win rate, avg questions, or wrong-guess traps if telemetry exists; otherwise explain the sharpest deduction path).
   - Paragraph 2: The geographic profile (terrain, borders, coastline, or neighbors that separate {country_name} from look-alikes).
5. "fun_facts": 4 to 5 genuinely surprising, memorable curiosities extracted directly from the Wikipedia sections above.
   - Use at least 3 to 4 DISTINCT categories across the 4 to 5 facts.
   - Each item MUST have:
     - "title": 3 to 6 word punchy hook that strictly matches the claim in "description" (never write a contradicting title!).
     - "category": EXACTLY one of "Name Origin", "Geography", "Nature & Wildlife", "Culture & Oddities", "History", "Science & Records".
     - "description": 2 to 3 crisp, vivid sentences naming {country_name} directly (no dangling pronouns), grounded in concrete details from the provided Wikipedia excerpts.
     - "wiki_section": exact section name copied from the [SECTION: ...] label used (e.g. "Etymology", "Biodiversity", "Culture", "History").
   - DO NOT include a "wiki_url" field; URLs are resolved deterministically by the server.
   - DO NOT repeat basic dossier stats (population, land area, capital name alone, driving side, how many borders it has, or which continent it is in).
   - DO NOT include any "trivia_quiz" field.

STYLE RULE:
Never use em dashes (—) or en dashes (–) anywhere in the title, subtitle, summary, editorial_body, or fun_facts. Use commas, colons, periods, parentheses, or standard hyphens instead so the writing reads cleanly and naturally.

Return ONLY the raw JSON object.
"""

    loop = asyncio.get_running_loop()
    for model_name in [PRIMARY_MODEL, FALLBACK_MODEL]:
        try:
            logger.info(f"Calling Gemini model {model_name} for blog post ({country_name})...")
            res = await loop.run_in_executor(None, _call_gemini_api, model_name, prompt, api_key, 45)
            if not isinstance(res, dict) or not res.get("fun_facts"):
                raise ValueError("Provider output must include substantive fun facts")
            payload = _assemble_blog_post_payload(
                country_name,
                country_facts,
                res,
                post_date,
                actual_questions,
                player_summary,
                wiki_sections=wiki_sections,
                wiki_summary=wiki_summary,
            )
            provenance_fragments = list(wiki_fragments)
            if wiki_sections and wiki_sections.get("has_citation_needed"):
                provenance_fragments.append("[citation needed]")
            payload.update(_generation_provenance(provenance_fragments, ai_assisted=True))
            payload = _validate_generated_payload(payload)
            logger.info(f"Successfully generated blog content using {model_name} for {country_name}")
            return payload
        except Exception as e:
            logger.warning(f"Model {model_name} failed for {country_name}: {type(e).__name__}: {e}")

    logger.warning(f"All AI models failed for {country_name}, using deterministic template.")
    return _generate_fallback_template(country_name, wiki_fragments, post_date, actual_questions, player_summary)


def _build_fallback_facts_and_quiz(
    country_name: str,
    country_facts: Dict[str, Any],
) -> tuple[List[Dict[str, str]], Optional[Dict[str, str]]]:
    """Build 2 grounded fallback facts from SQLite facts without fabricating a quiz."""
    facts: List[Dict[str, str]] = []
    borders = country_facts.get("borders")
    water = country_facts.get("water_access")
    driving = country_facts.get("driving_side")
    area = country_facts.get("area_km2")
    pop = country_facts.get("population")
    region = country_facts.get("region") or country_facts.get("continent")

    if borders and borders != "N/A" and borders != "None":
        border_list = [b.strip() for b in borders.split(",") if b.strip()]
        facts.append({
            "title": "Border Footprint",
            "category": "Geography",
            "description": f"{country_name} shares land borders with {len(border_list)} neighbor{'s' if len(border_list) != 1 else ''}: {', '.join(border_list[:5])}{'…' if len(border_list) > 5 else ''}.",
        })
    elif water and water != "N/A":
        facts.append({
            "title": "Island & Sea Access",
            "category": "Geography",
            "description": f"{country_name} has no land borders and connects directly to {water}.",
        })

    if driving in {"Left", "Right"}:
        facts.append({
            "title": "Road Rules",
            "category": "Culture & Oddities",
            "description": f"Vehicles in {country_name} drive on the {driving.lower()} side of the road.",
        })
    elif area and area != "N/A" and pop and pop != "N/A":
        facts.append({
            "title": "Scale on the Map",
            "category": "Geography",
            "description": f"{country_name} spans {area} with a recorded population of {pop}.",
        })

    if len(facts) < 2 and region and region != "N/A":
        facts.append({
            "title": "Regional Placement",
            "category": "Geography",
            "description": f"On the world map, {country_name} sits within {region}.",
        })

    return facts[:2], None


def _normalize_fun_facts(
    raw_facts: List[Any],
    *,
    wiki_sections: Optional[Dict[str, Any]] = None,
    wiki_summary: Optional[Dict[str, str]] = None,
) -> List[Dict[str, Any]]:
    from utils.wiki_fact_extractor import resolve_verified_wiki_url

    allowed_categories = {
        "Name Origin",
        "Geography",
        "Nature & Wildlife",
        "Culture & Oddities",
        "History",
        "Science & Records",
    }
    canonical_url = wiki_summary.get("canonical_url") if wiki_summary else None
    headings = (wiki_sections or {}).get("headings") or []

    normalized: List[Dict[str, Any]] = []
    for item in raw_facts[:5]:
        if not isinstance(item, dict):
            continue
        title = item.get("title")
        description = item.get("description")
        if not isinstance(title, str) or not isinstance(description, str):
            continue
        clean_item: Dict[str, Any] = {
            "title": title.strip(),
            "description": description.strip(),
        }
        category = item.get("category")
        if isinstance(category, str) and category.strip() in allowed_categories:
            clean_item["category"] = category.strip()
        wiki_section = item.get("wiki_section")
        if isinstance(wiki_section, str) and wiki_section.strip():
            clean_item["wiki_section"] = wiki_section.strip()
        # Never trust any LLM-invented wiki_url; only resolve deterministically.
        verified_url = resolve_verified_wiki_url(
            canonical_url,
            clean_item.get("wiki_section"),
            headings,
        )
        if verified_url:
            clean_item["wiki_url"] = verified_url
        normalized.append(clean_item)
    return normalized


def _assemble_blog_post_payload(
    country_name: str,
    country_facts: Dict[str, Any],
    ai_data: Dict[str, Any],
    post_date: date,
    actual_questions: Optional[List[Dict[str, Any]]] = None,
    player_summary: Optional[Dict[str, Any]] = None,
    *,
    wiki_sections: Optional[Dict[str, Any]] = None,
    wiki_summary: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    steps = get_deduction_steps(country_name, actual_questions)
    pro_tip = get_curator_pro_tip(country_name, country_facts)
    fallback_facts, fallback_quiz = _build_fallback_facts_and_quiz(country_name, country_facts)
    raw_fun_facts = ai_data.get("fun_facts") or fallback_facts
    fun_facts = _normalize_fun_facts(
        raw_fun_facts,
        wiki_sections=wiki_sections,
        wiki_summary=wiki_summary,
    ) if isinstance(raw_fun_facts, list) else fallback_facts
    raw_editorial_body = ai_data.get("editorial_body")
    if isinstance(raw_editorial_body, list):
        editorial_body = "\n\n".join(str(p).strip() for p in raw_editorial_body if isinstance(p, str) and p.strip())
    elif isinstance(raw_editorial_body, str):
        editorial_body = raw_editorial_body.strip()
    else:
        editorial_body = ""
    if editorial_body:
        markdown = editorial_body
    else:
        from utils.water_hierarchy import is_marine_water_body
        region_str = country_facts.get("region") or country_facts.get("continent") or "the world"
        capital_str = country_facts.get("capital")
        cap_phrase = f" with its capital at {capital_str}" if capital_str and capital_str != "N/A" else ""
        water_str = country_facts.get("water_access")
        borders_str = country_facts.get("borders")
        geo_parts = []
        if water_str and water_str != "N/A":
            water_items = [w.strip() for w in water_str.split(",") if w.strip()]
            marine = [w for w in water_items if is_marine_water_body(w)]
            inland = [w for w in water_items if not is_marine_water_body(w)]
            if marine:
                geo_parts.append(f"maritime coastal access along the {', '.join(marine)}")
            if inland:
                geo_parts.append(f"shoreline along inland water ({', '.join(inland)})")
        if borders_str and borders_str != "N/A" and borders_str != "None":
            geo_parts.append(f"land borders with {borders_str}")
        geo_phrase = f" Key recorded geographical features include {'; '.join(geo_parts)}." if geo_parts else ""
        perf_line = ""
        if player_summary and player_summary.get("total_players", 0) > 0:
            perf_line = (
                f"\n\n## How Players Handled It\n\n"
                f"{player_summary['total_players']} challengers tackled {country_name}, "
                f"with {player_summary.get('win_rate_pct', 0)}% solving it in an average of "
                f"{player_summary.get('avg_questions_won', 0)} questions."
            )
        markdown = f"## Geographic Profile\n\n{country_name} is situated in {region_str}{cap_phrase}.{geo_phrase}{perf_line}"

    deduction_masterclass = {
        "steps": steps,
        "pro_tip": pro_tip,
    }
    # An omitted quiz is legitimate; a present invalid quiz must never be dropped.
    if "trivia_quiz" in ai_data:
        deduction_masterclass["quiz"] = ai_data["trivia_quiz"]
    elif fallback_quiz is not None:
        deduction_masterclass["quiz"] = fallback_quiz

    title = ai_data.get("title") or f"Countrydle Solution: {country_name}"
    subtitle = ai_data.get("subtitle") or f"Country dossier, player misses map & Wikipedia curiosities for {country_name}."
    summary = ai_data.get("summary") or f"Yesterday's Countrydle mystery country was {country_name}."

    return {
        "title": title,
        "subtitle": subtitle,
        "reading_time_minutes": 2,
        "summary": summary,
        "fast_facts": {
            "capital": country_facts.get("capital", "N/A"),
            "continent": country_facts.get("continent", "N/A"),
            "region": country_facts.get("region", "N/A"),
            "population": country_facts.get("population", "N/A"),
            "area": country_facts.get("area_km2", "N/A"),
            "coastline": country_facts.get("water_access", "N/A"),
            "borders": country_facts.get("borders", "N/A"),
            "languages": country_facts.get("languages", "N/A"),
        },
        "fun_facts": fun_facts,
        "deduction_masterclass": deduction_masterclass,
        "content_markdown": markdown,
    }


def _generation_provenance(wiki_fragments: List[str], *, ai_assisted: bool) -> Dict[str, Any]:
    origin = "AI-assisted recap" if ai_assisted else "Automatically assembled template recap"
    note = (
        f"{origin} using stored country facts"
        + (" and local article excerpts without retained source URLs" if ai_assisted else "")
        + ". No external source pages were fetched for this recap. No human editorial review was recorded during generation."
    )
    if any(
        _CITATION_NEEDED.search(fragment.replace("\\", ""))
        or "citation needed" in fragment.lower()
        for fragment in wiki_fragments
    ):
        note += " Retrieved excerpts include unresolved [citation needed] warnings."
        if not ai_assisted:
            note += " No excerpt claims were included in the template."
        note += " Warning-bearing claims must not be treated as verified without checking their evidence."
    return {"source_links": [], "editorial_note": note, "ai_assisted": ai_assisted}


def _used_question_sources(
    questions: List[Dict[str, Any]], steps: List[Dict[str, Any]]
) -> List[Dict[str, str]]:
    """Retain cited stored evidence only for questions included in this recap."""
    used = {(step["question"], step["answer"], step["explanation"]) for step in steps}
    sources = []
    seen = set()
    for question in questions:
        if (question["question"], question["answer"], question["explanation"]) not in used:
            continue
        for evidence in question.get("fact_provenance") or []:
            if not isinstance(evidence, dict):
                continue
            provenance = evidence.get("provenance")
            if not isinstance(provenance, dict) or provenance.get("status") != "cited":
                continue
            citation, url = provenance.get("citation"), provenance.get("source_url")
            if not isinstance(citation, str) or not citation.strip() or not isinstance(url, str):
                continue
            try:
                source = BlogSourceLink(label=citation.strip()[:200], url=url)
            except ValidationError:
                continue
            if source.url not in seen:
                seen.add(source.url)
                sources.append(source.model_dump())
                if len(sources) == 20:
                    return sources
    return sources


def _generate_fallback_template(
    country_name: str, 
    wiki_fragments: List[str], 
    post_date: date,
    actual_questions: Optional[List[Dict[str, Any]]] = None,
    player_summary: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    country_facts = get_country_sqlite_facts(country_name)
    payload = _assemble_blog_post_payload(country_name, country_facts, {}, post_date, actual_questions, player_summary)
    payload.update(_generation_provenance(wiki_fragments, ai_assisted=False))
    return _validate_generated_payload(payload)


async def create_daily_blog_post(
    engine: AsyncEngine,
    country_id: int,
    country_name: str,
    post_date: date,
) -> DailyBlogPost:
    """Build an unsaved recap from scalar inputs using an owned read session.

    Callers must finish their discovery transaction before invoking generation;
    no caller session or ORM instance is retained across provider I/O.
    """
    from utils.rag_fragments_store import get_entity_fragments

    fragments = get_entity_fragments(
        "country",
        entity_id=country_id,
        entity_name=country_name,
        limit=25,
    )
    async with AsyncSession(bind=engine) as input_session:
        if not fragments:
            res = await input_session.execute(
                select(CountryFragment.text)
                .where(CountryFragment.country_id == country_id)
                .limit(25)
            )
            fragments = list(res.scalars().all())
        day_id = await input_session.scalar(
            select(CountrydleDay.id).where(CountrydleDay.date == post_date)
        )

        actual_questions: List[Dict[str, Any]] = []
        if day_id is not None:
            q_res = await input_session.execute(
                select(
                    CountrydleQuestion.question, CountrydleQuestion.answer,
                    CountrydleQuestion.explanation, CountrydleQuestion.fact_provenance,
                )
                .where(CountrydleQuestion.day_id == day_id, CountrydleQuestion.valid.is_(True))
                .order_by(CountrydleQuestion.id.asc())
                .limit(15)
            )
            for q in q_res.all():
                actual_questions.append({
                    "question": q.question or "",
                    "answer": "YES" if q.answer is True else "NO" if q.answer is False else "UNKNOWN",
                    "explanation": q.explanation or "",
                    "fact_provenance": q.fact_provenance or [],
                })

        player_summary: Optional[Dict[str, Any]] = None
        if day_id is not None:
            from db.models.countrydle import CountrydleGuess
            from db.repositories.participation import ParticipationRepository
            from sqlalchemy import func
            stats = await ParticipationRepository(input_session).get_stats(post_date, mode="countrydle")
            pitfalls_rows = (await input_session.execute(
                select(CountrydleGuess.guess, func.count(CountrydleGuess.id).label("cnt"))
                .where(CountrydleGuess.day_id == day_id, CountrydleGuess.answer.is_(False))
                .group_by(CountrydleGuess.guess)
                .order_by(func.count(CountrydleGuess.id).desc())
                .limit(4)
            )).all()
            player_summary = {
                **stats,
                "pitfalls": [{"guess": r.guess, "count": int(r.cnt)} for r in pitfalls_rows],
            }

    from utils.wiki_fact_extractor import extract_local_wiki_sections, fetch_wikipedia_summary

    # 3. Extract rich local Wikipedia sections + live summary (DB session already closed)
    wiki_sections = extract_local_wiki_sections(country_name)
    wiki_summary = await fetch_wikipedia_summary(country_name)

    # 4. Generate content via Gemini (with questions log, player stats, Wikipedia sections, and anti-slop rules)
    payload = await generate_blog_content_ai(
        country_name,
        fragments,
        post_date,
        actual_questions,
        player_summary,
        wiki_sections=wiki_sections,
        wiki_summary=wiki_summary,
    )
    steps = (payload.get("deduction_masterclass") or {}).get("steps") or []
    payload["source_links"] = _used_question_sources(actual_questions, steps)
    if wiki_summary and wiki_summary.get("canonical_url"):
        wiki_src = BlogSourceLink(
            label=f"Wikipedia: {wiki_summary['title']}",
            url=wiki_summary["canonical_url"],
        ).model_dump()
        if all(s["url"] != wiki_src["url"] for s in payload["source_links"]):
            if len(payload["source_links"]) < 20:
                payload["source_links"].append(wiki_src)
        payload["editorial_note"] += (
            " Fun facts were extracted from Wikipedia sections with the canonical article URL verified during generation."
        )
    elif any(s.get("url") for s in payload["source_links"]):
        payload["editorial_note"] += (
            " Listed links are citations attached to the stored question evidence used "
            "in this recap, not source pages fetched again during generation."
        )

    # Sources and provenance are assembled after provider validation; validate them too.
    payload = _validate_generated_payload(payload)
    slug = generate_slug(post_date, country_name)

    post = DailyBlogPost(
        date=post_date,
        country_id=country_id,
        slug=slug,
        title=payload["title"],
        subtitle=payload["subtitle"],
        reading_time_minutes=payload.get("reading_time_minutes", 2),
        summary=payload.get("summary", ""),
        fast_facts=payload.get("fast_facts"),
        fun_facts=payload.get("fun_facts", []),
        deduction_masterclass=payload.get("deduction_masterclass"),
        content_markdown=payload.get("content_markdown", ""),
        source_links=payload["source_links"],
        editorial_note=payload["editorial_note"],
        ai_assisted=payload["ai_assisted"],
        reviewed_by_id=None,
        reviewed_at=None,
    )

    return post
