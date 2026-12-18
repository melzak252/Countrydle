"""Deterministic AST and bilingual fallback guards for World Random Challenge rules."""

from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Optional, Sequence
import unicodedata

from world_challenge.catalog import BAN_RULES


@dataclass(frozen=True)
class RuleViolation:
    rule_id: str
    rule_label: str
    message: str


PLAN_RELATION_TO_BANS: dict[str, set[str]] = {
    "no_continents": {"continent", "geographic_area", "region", "subregion"},
    "no_hemispheres": {
        "hemisphere",
        "coordinates",
        "coordinates.latitude",
        "coordinates.longitude",
        "latitude",
        "longitude",
        "min_latitude",
        "max_latitude",
        "min_longitude",
        "max_longitude",
    },
    "no_neighbors": {"borders_country", "is_island"},
    "no_languages": {"official_language"},
    "no_water": {"water_access", "marine_access", "major_rivers", "is_island"},
    "no_flags": {"flag_color", "flag_symbol"},
    "no_numbers": {"population", "area", "area_km2"},
    "no_blocs": {"membership", "historical_union"},
}

PLAN_OPERATOR_TO_BANS: dict[str, set[str]] = {
    "no_hemispheres": {"north_of", "south_of", "east_of", "west_of"},
    "no_alphabet": {
        "starts_with",
        "ends_with",
        "contains_text",
        "has_space",
        "has_hyphen",
        "word_count_equals",
        "word_count_greater_than",
        "word_count_less_than",
        "char_count_equals",
        "char_count_greater_than",
        "char_count_less_than",
    },
}

_BAN_VIOLATION_TOPICS: dict[str, str] = {
    "no_continents": "continent and region questions aren't allowed in this challenge",
    "no_hemispheres": "hemisphere, equator, meridian, and compass-direction questions aren't allowed in this challenge",
    "no_neighbors": "border, neighbor, and island-nation questions aren't allowed in this challenge",
    "no_languages": "language questions aren't allowed in this challenge",
    "no_water": "ocean, sea, coastline, river, and island questions aren't allowed in this challenge",
    "no_flags": "flag color and flag symbol questions aren't allowed in this challenge",
    "no_numbers": "population and land area questions aren't allowed in this challenge",
    "no_alphabet": "name spelling, letter, and word/character count questions aren't allowed in this challenge (direct country name guesses still work)",
    "no_blocs": "international membership and historical union questions aren't allowed in this challenge",
}


def _make_violation(rule_id: str) -> RuleViolation:
    rule = BAN_RULES[rule_id]
    topic = _BAN_VIOLATION_TOPICS[rule_id]
    return RuleViolation(
        rule_id=rule_id,
        rule_label=rule.label,
        message=f"Blocked by active rule — {rule.label}: {topic}. Your question wasn't deducted.",
    )


def extract_plan_relations_and_operators(plan: dict | list | None) -> tuple[set[str], set[str]]:
    """Collect all referenced relations and AST operators from dict or wire-list plans."""
    relations: set[str] = set()
    operators: set[str] = set()

    def walk(node: object) -> None:
        if isinstance(node, list):
            for item in node:
                walk(item)
            return
        if not isinstance(node, dict):
            return
        op = node.get("operator")
        if isinstance(op, str) and op:
            operators.add(op)
        for key in ("left", "right", "items"):
            ref = node.get(key)
            if isinstance(ref, dict):
                rel = ref.get("relation")
                if isinstance(rel, str) and rel:
                    relations.add(rel)
                    relations.add(rel.split(".")[0])
        if "condition" in node:
            walk(node.get("condition"))
        if isinstance(node.get("conditions"), list):
            for child in node["conditions"]:
                walk(child)

    walk(plan)
    return relations, operators


def check_plan_rule_violation(
    plan: dict | list | None,
    active_bans: Sequence[str],
) -> Optional[RuleViolation]:
    """Return a RuleViolation if the parsed AST touches any active banned relation or operator."""
    if not plan or not active_bans:
        return None
    relations, operators = extract_plan_relations_and_operators(plan)

    for ban_id in active_bans:
        if ban_id not in BAN_RULES:
            continue
        banned_rels = PLAN_RELATION_TO_BANS.get(ban_id, set())
        if relations & banned_rels:
            return _make_violation(ban_id)
        banned_ops = PLAN_OPERATOR_TO_BANS.get(ban_id, set())
        if operators & banned_ops:
            return _make_violation(ban_id)
    return None


def _fold_text(text: str) -> str:
    folded = text.casefold().replace("ł", "l")
    if not folded.isascii():
        folded = "".join(
            ch for ch in unicodedata.normalize("NFKD", folded) if not unicodedata.combining(ch)
        )
    return re.sub(r"\s+", " ", folded).strip()


# Bilingual (EN + PL, ASCII-folded) fallback keyword/intent patterns so banned topics
# cannot sneak past via LLM RAG fallback when local planner returns supported=False.
_FALLBACK_PATTERNS: dict[str, re.Pattern[str]] = {
    "no_continents": re.compile(
        r"\b(?:"
        r"continents?|kontynent\w*|eurasia|eurazj\w*|subregions?|subregion\w*|"
        r"europe|europ\w*|asia|azj\w*|(?<!south\s)africa(?!n\s+republic)|afry[kc]\w*|"
        r"north america|south america|americas?|amery[kc]\w*|oceania|oceani\w*|"
        r"balkans?|balkan\w*|middle east|bliski\w* wsch\w*|caribbean|karaib\w*|"
        r"scandinavi\w*|skandynaw\w*|nordic|nordyck\w*|iberia\w*|iber\w*|"
        r"benelux|maghreb|magreb|sahel|indochina|indochin\w*|horn of africa|"
        r"new world|old world|nowy swiat|stary swiat|"
        r"latin america|ameryk\w* lacinsk\w*"
        r")\b",
        re.IGNORECASE,
    ),
    "no_hemispheres": re.compile(
        r"\b(?:"
        r"hemispheres?|polkul\w*|equator\w*|rownik\w*|"
        r"prime meridian|greenwich|meridian\w*|poludnik\w*|parallel\w*|rownoleznik\w*|"
        r"tropics?|tropic of cancer|tropic of capricorn|zwrotnik\w*|"
        r"arctic circle|antarctic circle|kolo podbiegunowe|"
        r"latitudes?|szerokosc\w* geograf\w*|longitudes?|dlugosc\w* geograf\w*|"
        r"(?:north|south|east|west)\s+of\b|"
        r"(?:na\s+)?(?:polnoc|poludnie|wschod|zachod)\s+od\b|"
        r"(?:northern|southern|eastern|western)\s+hemisphere"
        r")\b",
        re.IGNORECASE,
    ),
    "no_neighbors": re.compile(
        r"\b(?:"
        r"borders?|bordering|neighbours?|neighbors?|neighbouring|neighboring|"
        r"granic\w*|sasiad\w*|enclave\w*|enklaw\w*|exclave\w*|eksklaw\w*|"
        r"surrounded by|otoczon\w* przez|landlocked by|land\s+neighbors?|land\s+neighbours?|"
        r"island\s+(?:country|nation|state)|wysp\w*"
        r")\b",
        re.IGNORECASE,
    ),
    "no_languages": re.compile(
        r"\b(?:"
        r"languages?|jezyk\w*|mow\w*(?:\s+\w+){0,3}\s+po\b|"
        r"po\s+(?:polsku|angielsku|hiszpansku|francusku|arabsku|portugalsku|niemiecku|rosyjsku|chinsku|turecku|wlosku|japonsku|koreansku|hindi)|"
        r"speak\w*\s+(?:french|spanish|english|arabic|portuguese|german|russian|sloven|polish|chinese|mandarin|hindi|turkish)|"
        r"official\s+language|urzedow\w*\s+jezyk\w*|jezyk\w*\s+urzedow\w*|"
        r"slavic|slowiansk\w*|romance\s+language|germani[c]?\s+language|"
        r"francophone|anglophone|lusophone|hispanophone|arabic-speaking"
        r")\b",
        re.IGNORECASE,
    ),
    "no_water": re.compile(
        r"\b(?:"
        r"oceans?|ocean\w*|seas?|morz\w*|morski\w*|coastlines?|coasts?|wybrze\w*|"
        r"landlocked|bez\s+dostepu\s+do\s+morza|dostep\w*\s+do\s+(?:morza|oceanu|wody)|"
        r"rivers?|rzek\w*|lakes?|jezior\w*|bays?|zatok\w*|gulfs?|straits?|ciesnin\w*|"
        r"pacific|atlantic|indian\s+ocean|arctic\s+ocean|mediterranean|srodziemn\w*|"
        r"baltic|baltyk\w*|black\s+sea|morze\s+czarne|red\s+sea|morze\s+czerwone|"
        r"caspian|kaspijsk\w*|archipelago|archipelag\w*|island\s+(?:country|nation|territory)|wysp\w*"
        r")\b",
        re.IGNORECASE,
    ),
    "no_flags": re.compile(
        r"\b(?:"
        r"flags?|fladz\w*|flag[aiueoy]\w*|sztandar\w*|coat\s+of\s+arms|godl\w*|herb\w*|"
        r"tricolor\w*|bicolor\w*|trojkolor\w*|union\s+jack|crescent\s+on\s+flag|gwiazd\w*\s+na\s+fladze|"
        r"krzyz\w*\s+na\s+fladze|pask\w*\s+na\s+fladze"
        r")\b",
        re.IGNORECASE,
    ),
    "no_numbers": re.compile(
        r"\b(?:"
        r"populations?|populacj\w*|ludnosc\w*|mieszkanc\w*|inhabitants?|citizens?|people\s+live|"
        r"area|powierzchni\w*|square\s+kilomet\w*|km2|km²|"
        r"more\s+populated|less\s+populated|larger\s+than|smaller\s+than|"
        r"wieksz\w*\s+ni[zż]|mniejsz\w*\s+ni[zż]|gestosc\w*\s+zaludnienia|population\s+density"
        r")\b",
        re.IGNORECASE,
    ),
    "no_alphabet": re.compile(
        r"\b(?:"
        r"letters?|liter\w*|alphabet\w*|alfabe\w*|vowels?|samoglos\w*|consonants?|spolglos\w*|"
        r"syllables?|sylab\w*|starts?\s+with|begins?\s+with|ends?\s+with|"
        r"zaczyna\w*\s+si[eę]|ko[nń]czy\w*\s+si[eę]|"
        r"how\s+many\s+(?:letters|words)|ile\s+(?:liter|slow|wyrazow)|"
        r"word\s+count|character\s+count|hyphen|laczni\w*|two\s+words|dwa\s+wyrazy|"
        r"contains?\s+the\s+(?:letter|word|substring)"
        r")\b",
        re.IGNORECASE,
    ),
    "no_blocs": re.compile(
        r"\b(?:"
        r"eu|ue|european\s+union|unia\s+europejska|unii\s+europejskiej|"
        r"nato|pakt\w*\s+polnocnoatlantyck\w*|schengen|un|onz|united\s+nations|narodow\w*\s+zjednoczon\w*|"
        r"g7|g20|oecd|asean|brics|african\s+union|commonwealth|wspolnot\w*\s+narodow|"
        r"ussr|zsrr|soviet|radzieck\w*|warsaw\s+pact|uklad\w*\s+warszawsk\w*|"
        r"yugoslavia|jugoslawi\w*|czechoslovakia|czechoslowacj\w*|"
        r"ottoman|osmansk\w*|austro-hungar\w*|austro-wegr\w*|"
        r"british\s+empire|french\s+empire|spanish\s+empire|portuguese\s+empire|"
        r"colonies|colony|koloni\w*|empires?|emperors?|imperium|member\s+of|czlonk\w*"
        r")\b",
        re.IGNORECASE,
    ),
}


def check_text_rule_violation(
    texts: Sequence[Optional[str]],
    active_bans: Sequence[str],
) -> Optional[RuleViolation]:
    """Check raw/improved question prose for banned topics before LLM RAG fallback."""
    if not active_bans:
        return None
    combined = " ".join(_fold_text(t) for t in texts if isinstance(t, str) and t.strip())
    if not combined:
        return None
    for ban_id in active_bans:
        if ban_id not in BAN_RULES:
            continue
        pattern = _FALLBACK_PATTERNS.get(ban_id)
        if pattern and pattern.search(combined):
            return _make_violation(ban_id)
    return None
