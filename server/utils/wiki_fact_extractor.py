"""Extract rich, clean sections from local Wikipedia markdown and live summaries.

Used by the daily blog generator to ground fun facts in diverse Wikipedia sections
(Etymology, Geography, Biodiversity, Culture, History, Science, etc.) with
verified canonical URLs and section anchors.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

WIKI_USER_AGENT = "CountrydleBot/1.0 (https://countrydle.com; geography-game-recap)"

# Known ambiguous or redirected country names -> exact English Wikipedia article titles
WIKI_TITLE_OVERRIDES: Dict[str, str] = {
    "Georgia": "Georgia_(country)",
    "Congo": "Republic_of_the_Congo",
    "Republic of the Congo": "Republic_of_the_Congo",
    "DR Congo": "Democratic_Republic_of_the_Congo",
    "Ireland": "Republic_of_Ireland",
    "Micronesia": "Federated_States_of_Micronesia",
    "Palestine": "State_of_Palestine",
    "North Macedonia": "North_Macedonia",
    "Ivory Coast": "Ivory_Coast",
    "Côte d'Ivoire": "Ivory_Coast",
    "Czechia": "Czech_Republic",
    "East Timor": "East_Timor",
    "Timor-Leste": "East_Timor",
    "Cape Verde": "Cape_Verde",
    "Cabo Verde": "Cape_Verde",
    "São Tomé and Príncipe": "São_Tomé_and_Príncipe",
    "The Bahamas": "The_Bahamas",
    "Bahamas": "The_Bahamas",
    "The Gambia": "The_Gambia",
    "Gambia": "The_Gambia",
}

_CITATION_NEEDED_RE = re.compile(r"\[\s*citation\s*needed\s*\]", re.IGNORECASE)
_NUMERIC_CITE_RE = re.compile(r"\[(?:\d+|[a-z]|note\s*\d+|nb\s*\d+)\]", re.IGNORECASE)
_BACKSLASH_ESCAPE_RE = re.compile(r"\\([\-.\(\)_\*\[\]])")
_HEADING_RE = re.compile(r"^(#{2,3})\s+(.+?)\s*$")
_BOILERPLATE_PREFIXES = (
    "coordinates:",
    "!page semi-protected",
    "!page protected",
    "from wikipedia, the free encyclopedia",
    "main article:",
    "main articles:",
    "see also:",
    "further information:",
)
_HATNOTE_RE = re.compile(
    r'^(?:"[^"]+"\s+(?:and\s+"[^"]+"\s+)?redirect(?:s)?\s+here\.|for other uses,\s+see\b|this article is about\b|not to be confused with\b)',
    re.IGNORECASE,
)
_SKIP_SECTION_RE = re.compile(
    r"^(?:references|notes|further reading|external links|see also|bibliography|citations|gallery|sources|footnotes|general references|works cited)$",
    re.IGNORECASE,
)

# Priority buckets: (bucket_name, regex, max_sections, per_section_char_cap)
_TOPIC_BUCKETS: List[Tuple[str, re.Pattern[str], int, int]] = [
    ("etymology", re.compile(r"\b(?:etymology|name|toponymy|origin of the name)\b", re.IGNORECASE), 1, 1600),
    ("lead", re.compile(r"^lead$", re.IGNORECASE), 1, 1400),
    (
        "geo_nature",
        re.compile(r"\b(?:geography|topography|geology|climate|biodiversity|wildlife|flora|fauna|environment|hydrology)\b", re.IGNORECASE),
        3,
        1600,
    ),
    (
        "culture",
        re.compile(r"\b(?:culture|cuisine|gastronomy|sport|sports|architecture|music|art|arts|literature|media|heritage|tourism|festivals|folklore|cinema)\b", re.IGNORECASE),
        3,
        1500,
    ),
    (
        "science",
        re.compile(r"\b(?:science|technology|innovation|transport|space|energy)\b", re.IGNORECASE),
        1,
        1200,
    ),
    (
        "history",
        re.compile(r"\b(?:history|prehistory|ancient|medieval|kingdom|empire|colonial|independence)\b", re.IGNORECASE),
        2,
        1400,
    ),
]


def _default_data_dir() -> Path:
    base = Path(__file__).resolve().parent.parent
    return base / "data" if (base / "data").exists() else base.parent / "data"


def find_country_wiki_md(country_name: str, data_dir: Optional[Path] = None) -> Optional[Path]:
    """Locate the local Wikipedia markdown file for a country."""
    if not country_name or not country_name.strip():
        return None
    root = (data_dir or _default_data_dir()) / "countries"
    if not root.is_dir():
        return None
    exact = root / f"{country_name.strip()}.md"
    if exact.is_file():
        return exact
    target = country_name.strip().casefold()
    for path in root.glob("*.md"):
        if path.stem.casefold() == target:
            return path
    return None


def clean_wiki_markdown_text(text: str) -> str:
    """Clean Wikipedia markdown prose while preserving [citation needed] markers."""
    if not text:
        return ""

    # Temporarily shield [citation needed] so citation/escape stripping preserves it.
    placeholder = "__COUNTRYDLE_CITATION_NEEDED__"
    cleaned_lines: List[str] = []

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            cleaned_lines.append("")
            continue
        if line.startswith("|") or line.startswith("![") or line.startswith("<!--"):
            continue
        if line.startswith("---") and set(line.replace(" ", "")) <= {"-", ":"}:
            continue
        low = line.casefold()
        if any(low.startswith(prefix) for prefix in _BOILERPLATE_PREFIXES):
            continue
        if _HATNOTE_RE.match(line):
            continue
        # Drop stray image caption lines or single-word nav artifacts
        if low.startswith("file:") or low.startswith("image:"):
            continue
        # Protect [citation needed] before unescaping brackets and stripping [1], [a], etc.
        unescaped = _BACKSLASH_ESCAPE_RE.sub(r"\1", line)
        unescaped = unescaped.replace("\\", "")
        unescaped = _CITATION_NEEDED_RE.sub(placeholder, unescaped)
        unescaped = _NUMERIC_CITE_RE.sub("", unescaped)
        # Strip inline markdown links [label](url) -> label
        unescaped = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", unescaped)
        unescaped = re.sub(r"\s+", " ", unescaped).strip()
        if not unescaped:
            continue
        # Filter tiny standalone caption labels without sentence punctuation
        if len(unescaped) < 40 and "." not in unescaped and "!" not in unescaped:
            continue
        unescaped = unescaped.replace(placeholder, "[citation needed]")
        cleaned_lines.append(unescaped)

    joined = "\n".join(cleaned_lines)
    joined = re.sub(r"\n{3,}", "\n\n", joined)
    return joined.strip()


def _truncate_at_sentence(text: str, max_chars: int) -> str:
    if len(text) <= max_chars:
        return text
    snippet = text[:max_chars]
    last_end = max(snippet.rfind(". "), snippet.rfind("! "), snippet.rfind("? "))
    if last_end >= int(max_chars * 0.5):
        return snippet[: last_end + 1].strip()
    last_space = snippet.rfind(" ")
    if last_space > 0:
        return snippet[:last_space].strip()
    return snippet.strip()


def extract_local_wiki_sections(
    country_name: str,
    data_dir: Optional[Path] = None,
    max_total_chars: int = 11000,
) -> Dict[str, Any]:
    """Parse local country Wikipedia markdown into cleaned, prioritized sections."""
    empty: Dict[str, Any] = {
        "sections": {},
        "headings": [],
        "context_text": "",
        "has_citation_needed": False,
    }
    md_path = find_country_wiki_md(country_name, data_dir=data_dir)
    if md_path is None:
        return empty

    try:
        raw_content = md_path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        logger.debug("Could not read wiki markdown for %s: %s", country_name, exc)
        return empty

    raw_sections: List[Tuple[str, List[str]]] = []
    current_heading = "Lead"
    current_lines: List[str] = []
    headings: List[str] = []
    seen_headings: set[str] = set()

    for raw_line in raw_content.splitlines():
        m = _HEADING_RE.match(raw_line.strip())
        if m:
            raw_sections.append((current_heading, current_lines))
            heading_text = _BACKSLASH_ESCAPE_RE.sub(r"\1", m.group(2)).strip()
            heading_text = re.sub(r"\s+", " ", heading_text)
            current_heading = heading_text
            current_lines = []
            if heading_text and not _SKIP_SECTION_RE.match(heading_text):
                key = heading_text.casefold()
                if key not in seen_headings:
                    seen_headings.add(key)
                    headings.append(heading_text)
        else:
            current_lines.append(raw_line)
    raw_sections.append((current_heading, current_lines))

    sections: Dict[str, str] = {}
    for heading, lines in raw_sections:
        if heading != "Lead" and _SKIP_SECTION_RE.match(heading):
            continue
        cleaned = clean_wiki_markdown_text("\n".join(lines))
        if len(cleaned) >= 80:
            if heading in sections:
                sections[heading] = f"{sections[heading]}\n\n{cleaned}"
            else:
                sections[heading] = cleaned

    if not sections:
        return {
            "sections": {},
            "headings": headings,
            "context_text": "",
            "has_citation_needed": False,
        }

    selected_blocks: List[str] = []
    selected_names: List[str] = []
    used_names: set[str] = set()
    total_chars = 0

    for _bucket, pattern, max_sections, char_cap in _TOPIC_BUCKETS:
        picked = 0
        for heading, body in sections.items():
            if picked >= max_sections or total_chars >= max_total_chars:
                break
            if heading in used_names:
                continue
            if not pattern.search(heading):
                continue
            remaining = max_total_chars - total_chars
            if remaining < 200:
                break
            snippet = _truncate_at_sentence(body, min(char_cap, remaining))
            block = f"[SECTION: {heading}]\n{snippet}"
            selected_blocks.append(block)
            selected_names.append(heading)
            used_names.add(heading)
            total_chars += len(block) + 2
            picked += 1

    context_text = "\n\n".join(selected_blocks)
    has_citation_needed = bool(
        _CITATION_NEEDED_RE.search(context_text)
        or any(_CITATION_NEEDED_RE.search(v) for v in sections.values())
    )

    return {
        "sections": sections,
        "headings": headings,
        "selected_sections": selected_names,
        "context_text": context_text,
        "has_citation_needed": has_citation_needed,
    }


def wiki_section_anchor(section_title: str) -> str:
    """Convert a Wikipedia section title to a valid URL fragment anchor."""
    return urllib.parse.quote(section_title.strip().replace(" ", "_"), safe="_()-.,:")


def resolve_verified_wiki_url(
    canonical_url: Optional[str],
    section_name: Optional[str],
    available_headings: List[str],
) -> Optional[str]:
    """Return a verified English Wikipedia URL with #Section anchor only if heading exists."""
    if not canonical_url or not isinstance(canonical_url, str):
        return None
    clean_base = canonical_url.strip().split("#", 1)[0]
    parsed = urllib.parse.urlparse(clean_base)
    if (
        parsed.scheme != "https"
        or parsed.netloc != "en.wikipedia.org"
        or not parsed.path.startswith("/wiki/")
        or parsed.username is not None
        or parsed.password is not None
    ):
        return None

    if not section_name or not isinstance(section_name, str):
        return clean_base
    sec = section_name.strip()
    if not sec or sec.casefold() in {"lead", "lead summary"}:
        return clean_base

    sec_cf = sec.casefold()
    matched = next((h for h in available_headings if h.strip().casefold() == sec_cf), None)
    if not matched:
        return clean_base
    return f"{clean_base}#{wiki_section_anchor(matched)}"


def _fetch_wikipedia_summary_sync(country_name: str, timeout: float = 4.0) -> Optional[Dict[str, str]]:
    title_key = country_name.strip()
    if not title_key:
        return None
    wiki_title = WIKI_TITLE_OVERRIDES.get(title_key, title_key.replace(" ", "_"))
    encoded_title = urllib.parse.quote(wiki_title, safe="()_")
    url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{encoded_title}"
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.netloc != "en.wikipedia.org":
        return None

    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": WIKI_USER_AGENT,
            "Accept": "application/json",
        },
    )
    try:
        # nosemgrep: python.lang.security.audit.dynamic-urllib-use-detected.dynamic-urllib-use-detected
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if not isinstance(data, dict) or data.get("type") == "disambiguation":
            return None
        canonical_url = (
            (data.get("content_urls") or {}).get("desktop", {}).get("page")
            if isinstance(data.get("content_urls"), dict)
            else None
        )
        verified_url = resolve_verified_wiki_url(canonical_url, None, [])
        if not verified_url:
            return None
        return {
            "title": str(data.get("title") or title_key).strip(),
            "canonical_url": verified_url,
            "extract": str(data.get("extract") or "").strip(),
            "description": str(data.get("description") or "").strip(),
        }
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError, OSError) as exc:
        logger.debug("Wikipedia summary fetch failed for %s: %s", country_name, exc)
        return None


async def fetch_wikipedia_summary(country_name: str, timeout: float = 4.0) -> Optional[Dict[str, str]]:
    """Fetch canonical Wikipedia page summary asynchronously without blocking the event loop."""
    return await asyncio.to_thread(_fetch_wikipedia_summary_sync, country_name, timeout)
