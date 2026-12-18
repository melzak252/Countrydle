"""Curated challenge presets, atomic rule modifiers, Chaos Roulette, and HMAC tokens."""

from __future__ import annotations

import base64
from dataclasses import dataclass
import hashlib
import hmac
import json
import os
from pathlib import Path
import random
import sqlite3
from typing import Literal, Optional, Sequence

_APP_DIR = Path(__file__).resolve().parent
_DATA_DIR = (
    _APP_DIR.parent / "data"
    if (_APP_DIR.parent / "data").exists()
    else _APP_DIR.parents[1] / "data"
)
DEFAULT_DB_PATH = _DATA_DIR / "country_facts.sqlite"

SECRET_KEY = os.getenv("SECRET_KEY", "fallback_countrydle_secret")

Difficulty = Literal["easy", "medium", "hard", "wild"]


@dataclass(frozen=True)
class RuleDefinition:
    id: str
    label: str
    short_label: str
    description: str
    kind: Literal["ban", "twist"]


@dataclass(frozen=True)
class ChallengePreset:
    id: str
    name: str
    difficulty: Difficulty
    tagline: str
    max_questions: int
    max_guesses: int
    bans: tuple[str, ...]
    twists: tuple[str, ...]
    is_dynamic: bool = False


@dataclass(frozen=True)
class ResolvedChallengeConfig:
    seed: str
    preset_id: str
    preset_name: str
    difficulty: Difficulty
    tagline: str
    max_questions: int
    max_guesses: int
    bans: tuple[str, ...]
    twists: tuple[str, ...]
    is_dynamic: bool


@dataclass(frozen=True)
class ChallengeTokenPayload:
    seed: str
    preset_id: str
    country_id: int
    bans: tuple[str, ...]
    twists: tuple[str, ...]
    max_questions: int
    max_guesses: int


BAN_RULES: dict[str, RuleDefinition] = {
    "no_continents": RuleDefinition(
        id="no_continents",
        label="No Continents & Regions",
        short_label="No Continents",
        description="Continent and subregion questions (Europe, Balkans, Middle East, Caribbean, etc.) are blocked.",
        kind="ban",
    ),
    "no_hemispheres": RuleDefinition(
        id="no_hemispheres",
        label="No Hemispheres & Compass",
        short_label="No Hemispheres",
        description="Hemisphere, equator, meridian, and north/south/east/west direction questions are blocked.",
        kind="ban",
    ),
    "no_neighbors": RuleDefinition(
        id="no_neighbors",
        label="No Neighbors & Borders",
        short_label="No Neighbors",
        description="Land border, neighbor, border count, and island-nation questions are blocked.",
        kind="ban",
    ),
    "no_languages": RuleDefinition(
        id="no_languages",
        label="No Languages",
        short_label="No Languages",
        description="Official language and language-family questions are blocked.",
        kind="ban",
    ),
    "no_water": RuleDefinition(
        id="no_water",
        label="No Water & Seas",
        short_label="No Water",
        description="Oceans, seas, coastlines, landlocked status, rivers, and island questions are blocked.",
        kind="ban",
    ),
    "no_flags": RuleDefinition(
        id="no_flags",
        label="No Flags",
        short_label="No Flags",
        description="Flag color and flag symbol questions are blocked.",
        kind="ban",
    ),
    "no_numbers": RuleDefinition(
        id="no_numbers",
        label="No Numbers & Size",
        short_label="No Numbers",
        description="Population and land area threshold or comparison questions are blocked.",
        kind="ban",
    ),
    "no_alphabet": RuleDefinition(
        id="no_alphabet",
        label="No Alphabet Cheese",
        short_label="No Spelling",
        description="Letter-start/end, substring, hyphen/space, and word/character count questions are blocked. Direct country name checks still work.",
        kind="ban",
    ),
    "no_blocs": RuleDefinition(
        id="no_blocs",
        label="No Blocs & History",
        short_label="No Blocs",
        description="Current international memberships (EU, NATO, UN, etc.) and historical unions (USSR, empires) are blocked.",
        kind="ban",
    ),
}

TWIST_RULES: dict[str, RuleDefinition] = {
    "fog_of_war": RuleDefinition(
        id="fog_of_war",
        label="Fog of War",
        short_label="Fog of War",
        description="Automatic map coloring is disabled — mark countries manually.",
        kind="twist",
    ),
    "no_compass_hints": RuleDefinition(
        id="no_compass_hints",
        label="No Compass Hints",
        short_label="No Hints",
        description="Wrong guesses do not reveal distance (km) or compass bearing.",
        kind="twist",
    ),
    "sudden_death": RuleDefinition(
        id="sudden_death",
        label="Sudden Death",
        short_label="1 Guess",
        description="Only 1 guess allowed — make it count.",
        kind="twist",
    ),
    "tight_budget": RuleDefinition(
        id="tight_budget",
        label="Tight Budget",
        short_label="7Q · 2G",
        description="Reduced budget: 7 questions and 2 guesses.",
        kind="twist",
    ),
    "starting_clue": RuleDefinition(
        id="starting_clue",
        label="Starting Clue",
        short_label="Free Clue",
        description="Starts with 1 verified clue revealed upfront.",
        kind="twist",
    ),
}

CHALLENGE_PRESETS: tuple[ChallengePreset, ...] = (
    ChallengePreset(
        id="lost_on_globe",
        name="Lost on the Globe",
        difficulty="easy",
        tagline="No continent openers — navigate by oceans, neighbors, languages, and flags.",
        max_questions=10,
        max_guesses=3,
        bans=("no_continents",),
        twists=(),
    ),
    ChallengePreset(
        id="broken_compass",
        name="Broken Compass",
        difficulty="easy",
        tagline="No hemispheres, equator, or north/south/east/west comparisons.",
        max_questions=10,
        max_guesses=3,
        bans=("no_hemispheres",),
        twists=(),
    ),
    ChallengePreset(
        id="where_on_earth",
        name="Where on Earth?!",
        difficulty="medium",
        tagline="Kills both classic openers plus A-Z spelling shortcuts.",
        max_questions=10,
        max_guesses=3,
        bans=("no_continents", "no_hemispheres", "no_alphabet"),
        twists=(),
    ),
    ChallengePreset(
        id="border_blind",
        name="Border Blind",
        difficulty="medium",
        tagline="No land neighbors, no oceans, and no coastlines to triangulate from.",
        max_questions=10,
        max_guesses=3,
        bans=("no_neighbors", "no_water"),
        twists=(),
    ),
    ChallengePreset(
        id="silent_diplomat",
        name="Silent Diplomat",
        difficulty="medium",
        tagline="No language shortcuts and no EU, NATO, or empire clues.",
        max_questions=10,
        max_guesses=3,
        bans=("no_languages", "no_blocs"),
        twists=(),
    ),
    ChallengePreset(
        id="vexillologist_nightmare",
        name="Vexillologist's Nightmare",
        difficulty="medium",
        tagline="Pure map and cultural deduction — no flags, numbers, or spelling tricks.",
        max_questions=10,
        max_guesses=3,
        bans=("no_flags", "no_numbers", "no_alphabet"),
        twists=(),
    ),
    ChallengePreset(
        id="pure_culture",
        name="Pure Culture & Trivia",
        difficulty="hard",
        tagline="Physical geography is completely banned. You get 1 free dispatch clue.",
        max_questions=10,
        max_guesses=3,
        bans=("no_continents", "no_hemispheres", "no_neighbors", "no_water"),
        twists=("starting_clue",),
    ),
    ChallengePreset(
        id="blind_cartographer",
        name="Blind Cartographer",
        difficulty="hard",
        tagline="No continents, no bot map coloring, and no distance/compass guess hints.",
        max_questions=10,
        max_guesses=3,
        bans=("no_continents",),
        twists=("fog_of_war", "no_compass_hints"),
    ),
    ChallengePreset(
        id="one_shot",
        name="One Shot",
        difficulty="hard",
        tagline="Eight questions, one random rule ban, and a single sudden-death guess.",
        max_questions=8,
        max_guesses=1,
        bans=(),
        twists=("sudden_death",),
        is_dynamic=True,
    ),
    ChallengePreset(
        id="chaos_roulette",
        name="Chaos Roulette",
        difficulty="wild",
        tagline="Randomly spins 2-3 compatible bans and an optional twist each round.",
        max_questions=10,
        max_guesses=3,
        bans=(),
        twists=(),
        is_dynamic=True,
    ),
)

PRESET_BY_ID: dict[str, ChallengePreset] = {p.id: p for p in CHALLENGE_PRESETS}

_ONE_SHOT_BAN_POOL: tuple[str, ...] = (
    "no_continents",
    "no_hemispheres",
    "no_neighbors",
    "no_languages",
    "no_water",
)

_CHAOS_BAN_KEYS: tuple[str, ...] = tuple(BAN_RULES.keys())


def _seed_int(namespace: str, seed: str) -> int:
    digest = hashlib.sha256(f"{namespace}:{seed}".encode("utf-8")).hexdigest()
    return int(digest, 16)


def _roll_chaos_roulette(seed: str) -> tuple[tuple[str, ...], tuple[str, ...], int, int]:
    rng = random.Random(_seed_int("world-challenge-chaos", seed))
    ban_count = 2 if rng.random() < 0.55 else 3

    # Keep physical geography and high-leverage clues balanced: never stack
    # more than 2 of (no_continents, no_hemispheres, no_neighbors, no_water) with no_languages
    # unless total ban_count stays <= 3, so at least 6 rule families always remain open.
    candidates = list(_CHAOS_BAN_KEYS)
    chosen: list[str] = []
    while len(chosen) < ban_count:
        pick = rng.choice(candidates)
        if pick in chosen:
            continue
        # Avoid pairing no_neighbors + no_water + no_continents unless balanced cleanly
        tentative = set(chosen) | {pick}
        if len(tentative & {"no_continents", "no_hemispheres", "no_neighbors", "no_water"}) >= 3 and rng.random() < 0.5:
            continue
        chosen.append(pick)

    twists: list[str] = []
    if rng.random() < 0.45:
        twist_pool = ["fog_of_war", "no_compass_hints", "tight_budget", "starting_clue"]
        if len(chosen) == 2:
            twist_pool.append("sudden_death")
        twists.append(rng.choice(twist_pool))

    if "sudden_death" in twists:
        max_questions, max_guesses = 8, 1
    elif "tight_budget" in twists:
        max_questions, max_guesses = 7, 2
    else:
        max_questions, max_guesses = 10, 3

    return tuple(chosen), tuple(twists), max_questions, max_guesses


def resolve_challenge_config(seed: str, preset_id: Optional[str] = None) -> ResolvedChallengeConfig:
    """Resolve the active preset, bans, twists, and budgets deterministically for a seed."""
    if preset_id is None or not preset_id.strip():
        idx = _seed_int("world-challenge-preset", seed) % len(CHALLENGE_PRESETS)
        preset = CHALLENGE_PRESETS[idx]
    else:
        clean_id = preset_id.strip()
        preset = PRESET_BY_ID.get(clean_id)
        if preset is None:
            raise ValueError(f"Unknown challenge preset: {clean_id}")

    if preset.id == "one_shot":
        ban_idx = _seed_int("world-challenge-oneshot", seed) % len(_ONE_SHOT_BAN_POOL)
        bans = (_ONE_SHOT_BAN_POOL[ban_idx],)
        twists = preset.twists
        max_questions, max_guesses = preset.max_questions, preset.max_guesses
    elif preset.id == "chaos_roulette":
        bans, twists, max_questions, max_guesses = _roll_chaos_roulette(seed)
    else:
        bans = preset.bans
        twists = preset.twists
        max_questions, max_guesses = preset.max_questions, preset.max_guesses

    return ResolvedChallengeConfig(
        seed=seed,
        preset_id=preset.id,
        preset_name=preset.name,
        difficulty=preset.difficulty,
        tagline=preset.tagline,
        max_questions=max_questions,
        max_guesses=max_guesses,
        bans=bans,
        twists=twists,
        is_dynamic=preset.is_dynamic,
    )


def _format_population_bracket(pop: int) -> str:
    if pop < 1_000_000:
        return "Its population is under 1 million."
    if pop < 10_000_000:
        return "Its population is between 1 million and 10 million."
    if pop < 50_000_000:
        return "Its population is between 10 million and 50 million."
    if pop < 150_000_000:
        return "Its population is between 50 million and 150 million."
    return "Its population exceeds 150 million."


def _format_area_bracket(area: float) -> str:
    if area < 10_000:
        return "Its land area is under 10,000 km²."
    if area < 100_000:
        return "Its land area is between 10,000 and 100,000 km²."
    if area < 500_000:
        return "Its land area is between 100,000 and 500,000 km²."
    if area < 2_000_000:
        return "Its land area is between 500,000 and 2,000,000 km²."
    return "Its land area exceeds 2,000,000 km²."


def _mentions_country(clue: str, country_name: str, capital: Optional[str]) -> bool:
    lowered = clue.casefold()
    c_clean = country_name.strip().casefold()
    if c_clean and c_clean in lowered:
        return True
    if capital and capital.strip() and capital.strip().casefold() in lowered:
        return True
    return False


def _language_matches_country_stem(language: str, country_name: str) -> bool:
    lang_low = language.strip().casefold()
    country_low = country_name.strip().casefold()
    if not lang_low or not country_low:
        return False
    stem_len = min(4, len(country_low), len(lang_low))
    if stem_len >= 4 and lang_low[:stem_len] == country_low[:stem_len]:
        return True
    return False


def generate_starting_clue(
    country_name: str,
    active_bans: Sequence[str],
    seed: str,
    db_path: Optional[Path] = None,
) -> Optional[str]:
    """Build a deterministic, spoiler-free starting clue compatible with active bans."""
    path = db_path or DEFAULT_DB_PATH
    if not path.exists():
        return None

    ban_set = set(active_bans)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    try:
        clean = country_name.strip()
        row = conn.execute(
            "SELECT * FROM countries WHERE LOWER(app_country_name) = LOWER(?) OR LOWER(official_name) = LOWER(?)",
            (clean, clean),
        ).fetchone()
        if row is None:
            return None
        country_id = row["id"]
        capital = row["capital"]
        candidates: list[str] = []

        driving_side = (row["driving_side"] or "").strip().lower()
        if driving_side in {"left", "right"}:
            candidates.append(f"Vehicles drive on the {driving_side} side of the road.")

        religion = (row["dominant_religion"] or "").strip()
        if religion:
            candidates.append(f"The dominant religion category is {religion}.")

        gov = (row["government_type"] or "").strip()
        if gov:
            candidates.append(f"Its broad government form is classified as {gov}.")

        if "no_flags" not in ban_set:
            colors = [
                r[0]
                for r in conn.execute(
                    "SELECT color FROM country_flag_colors WHERE country_id = ? ORDER BY color",
                    (country_id,),
                ).fetchall()
                if r[0]
            ]
            if len(colors) >= 2:
                candidates.append(f"Its national flag contains {colors[0]} and {colors[1]}.")
            elif len(colors) == 1:
                candidates.append(f"Its national flag features {colors[0]}.")

        if "no_languages" not in ban_set:
            langs = [
                r[0]
                for r in conn.execute(
                    "SELECT language_name FROM country_languages WHERE country_id = ? ORDER BY language_name",
                    (country_id,),
                ).fetchall()
                if r[0] and not _language_matches_country_stem(r[0], country_name)
            ]
            if langs:
                candidates.append(f"One of its official languages is {langs[0]}.")

        if "no_numbers" not in ban_set:
            pop = row["population"]
            if isinstance(pop, (int, float)) and pop > 0:
                candidates.append(_format_population_bracket(int(pop)))
            area = row["area_km2"]
            if isinstance(area, (int, float)) and area > 0:
                candidates.append(_format_area_bracket(float(area)))

        safe_candidates = [
            c for c in candidates if not _mentions_country(c, country_name, capital)
        ]
        if not safe_candidates:
            return None
        idx = _seed_int("world-challenge-clue", f"{seed}:{country_name}") % len(safe_candidates)
        return safe_candidates[idx]
    finally:
        conn.close()


def generate_challenge_token(
    *,
    seed: str,
    preset_id: str,
    country_id: int,
    bans: Sequence[str],
    twists: Sequence[str],
    max_questions: int,
    max_guesses: int,
) -> str:
    """Create a tamper-proof HMAC-signed base64url token for a World Challenge round."""
    body_dict = {
        "v": 1,
        "s": seed,
        "p": preset_id,
        "c": int(country_id),
        "b": list(bans),
        "t": list(twists),
        "mq": int(max_questions),
        "mg": int(max_guesses),
    }
    raw_json = json.dumps(body_dict, separators=(",", ":"), sort_keys=True)
    encoded = base64.urlsafe_b64encode(raw_json.encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(
        SECRET_KEY.encode("utf-8"),
        f"world-challenge:{encoded}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:24]
    return f"{encoded}.{sig}"


def verify_challenge_token(token: str) -> Optional[ChallengeTokenPayload]:
    """Verify and decode a World Challenge token. Returns None if invalid or tampered."""
    if not token or not isinstance(token, str) or "." not in token:
        return None
    try:
        encoded, sig = token.rsplit(".", 1)
        expected_sig = hmac.new(
            SECRET_KEY.encode("utf-8"),
            f"world-challenge:{encoded}".encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()[:24]
        if not hmac.compare_digest(sig, expected_sig):
            return None

        padded = encoded + "=" * (-len(encoded) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if not isinstance(data, dict) or data.get("v") != 1:
            return None
        seed = str(data["s"])
        preset_id = str(data["p"])
        country_id = int(data["c"])
        bans = tuple(str(b) for b in data["b"])
        twists = tuple(str(t) for t in data["t"])
        max_questions = int(data["mq"])
        max_guesses = int(data["mg"])
        if country_id <= 0 or max_questions <= 0 or max_guesses <= 0:
            return None
        if any(b not in BAN_RULES for b in bans) or any(t not in TWIST_RULES for t in twists):
            return None
        return ChallengeTokenPayload(
            seed=seed,
            preset_id=preset_id,
            country_id=country_id,
            bans=bans,
            twists=twists,
            max_questions=max_questions,
            max_guesses=max_guesses,
        )
    except Exception:
        return None
