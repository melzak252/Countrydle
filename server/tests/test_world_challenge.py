"""Unit and API tests for World Random Challenge (/world-challenge)."""

from __future__ import annotations

import asyncio
from pathlib import Path
from types import SimpleNamespace
import sys

SERVER_DIR = Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from world_challenge.catalog import (
    BAN_RULES,
    CHALLENGE_PRESETS,
    TWIST_RULES,
    generate_challenge_token,
    generate_starting_clue,
    resolve_challenge_config,
    verify_challenge_token,
)
from world_challenge.rule_guard import (
    check_plan_rule_violation,
    check_text_rule_violation,
    extract_plan_relations_and_operators,
)


def test_presets_and_chaos_roulette_determinism_and_invariants():
    assert len(CHALLENGE_PRESETS) == 10
    for preset in CHALLENGE_PRESETS:
        cfg = resolve_challenge_config("seed-alpha", preset.id)
        assert cfg.preset_id == preset.id
        assert cfg.bans
        assert all(b in BAN_RULES for b in cfg.bans)
        assert all(t in TWIST_RULES for t in cfg.twists)

    for i in range(50):
        seed = f"chaos-seed-{i}"
        cfg1 = resolve_challenge_config(seed, "chaos_roulette")
        cfg2 = resolve_challenge_config(seed, "chaos_roulette")
        assert cfg1 == cfg2
        assert 2 <= len(cfg1.bans) <= 3
        assert len(set(cfg1.bans)) == len(cfg1.bans)
        assert len(cfg1.twists) <= 1
        assert not ({"sudden_death", "tight_budget"} <= set(cfg1.twists))
        if "sudden_death" in cfg1.twists:
            assert len(cfg1.bans) == 2
            assert cfg1.max_questions == 8
            assert cfg1.max_guesses == 1
        elif "tight_budget" in cfg1.twists:
            assert cfg1.max_questions == 7
            assert cfg1.max_guesses == 2
        else:
            assert cfg1.max_questions == 10
            assert cfg1.max_guesses == 3


def test_token_roundtrip_and_tamper_rejection():
    token = generate_challenge_token(
        seed="daily-2026-12-18",
        preset_id="where_on_earth",
        country_id=42,
        bans=("no_continents", "no_hemispheres", "no_alphabet"),
        twists=("fog_of_war",),
        max_questions=10,
        max_guesses=3,
    )
    decoded = verify_challenge_token(token)
    assert decoded is not None
    assert decoded.seed == "daily-2026-12-18"
    assert decoded.preset_id == "where_on_earth"
    assert decoded.country_id == 42
    assert decoded.bans == ("no_continents", "no_hemispheres", "no_alphabet")
    assert decoded.twists == ("fog_of_war",)

    # Tamper payload or signature
    body, sig = token.rsplit(".", 1)
    tampered_sig = ("0" if sig[0] != "0" else "1") + sig[1:]
    assert verify_challenge_token(f"{body}.{tampered_sig}") is None
    assert verify_challenge_token("not-a-token") is None
    assert verify_challenge_token("") is None


def test_plan_rule_violation_blocks_all_nine_bans_and_allows_direct_name():
    samples = [
        ("no_continents", {"operator": "contains", "left": {"entity": "target_country", "relation": "continent"}, "right": {"value": "Europe"}}),
        ("no_continents", {"operator": "contains", "left": {"entity": "target_country", "relation": "geographic_area"}, "right": {"value": "Balkans"}}),
        ("no_hemispheres", {"operator": "contains", "left": {"entity": "target_country", "relation": "hemisphere"}, "right": {"value": "Northern"}}),
        ("no_hemispheres", {"operator": "north_of", "left": {"entity": "target_country", "relation": "coordinates.latitude"}, "right": {"value": 10}}),
        ("no_neighbors", {"operator": "contains", "left": {"entity": "target_country", "relation": "borders_country"}, "right": {"value": "Germany"}}),
        ("no_languages", {"operator": "contains", "left": {"entity": "target_country", "relation": "official_language"}, "right": {"value": "Spanish"}}),
        ("no_water", {"operator": "contains", "left": {"entity": "target_country", "relation": "water_access"}, "right": {"value": "Ocean"}}),
        ("no_water", {"operator": "exists", "left": {"entity": "target_country", "relation": "marine_access"}}),
        ("no_flags", {"operator": "contains", "left": {"entity": "target_country", "relation": "flag_color"}, "right": {"value": "red"}}),
        ("no_numbers", {"operator": "greater_than", "left": {"entity": "target_country", "relation": "population"}, "right": {"value": 10000000}}),
        ("no_alphabet", {"operator": "starts_with", "left": {"entity": "target_country", "relation": "name"}, "right": {"value": "P"}}),
        ("no_alphabet", {"operator": "char_count_greater_than", "left": {"entity": "target_country", "relation": "name"}, "right": {"value": 6}}),
        ("no_blocs", {"operator": "contains", "left": {"entity": "target_country", "relation": "membership"}, "right": {"value": "EU"}}),
        ("no_blocs", {"operator": "contains", "left": {"entity": "target_country", "relation": "historical_union"}, "right": {"value": "USSR"}}),
    ]
    for ban_id, ast in samples:
        violation = check_plan_rule_violation(ast, [ban_id])
        assert violation is not None, f"Expected {ban_id} to block {ast}"
        assert violation.rule_id == ban_id

    # Wire-format list plan nested under "any"
    wire_plan = [
        {"operator": "contains", "left": {"entity": "item", "relation": "continent"}, "right": {"value": "Asia"}},
        {"operator": "any", "items": {"entity": "target_country", "relation": "borders_country"}, "args": [0]},
    ]
    rels, ops = extract_plan_relations_and_operators(wire_plan)
    assert "continent" in rels
    assert "borders_country" in rels
    assert "any" in ops
    assert check_plan_rule_violation(wire_plan, ["no_continents"]) is not None

    # Crucial invariant: no_alphabet must NOT block direct identity guesses ("Is it France?")
    direct_name_plan = {
        "operator": "equals",
        "left": {"entity": "target_country", "relation": "name"},
        "right": {"value": "France"},
    }
    assert check_plan_rule_violation(direct_name_plan, ["no_alphabet"]) is None


def test_bilingual_text_rule_guard_en_and_pl_and_safe_negatives():
    bilingual_blocked = [
        ("no_continents", "Is it in the Balkans?", "Czy leży w Ameryce Południowej?"),
        ("no_hemispheres", "Does it cross the equator?", "Czy leży na północ od równika?"),
        ("no_neighbors", "Does it have any landlocked neighbors?", "Czy graniczy z jakimś państwem?"),
        ("no_languages", "Is it a Slavic speaking country?", "Czy mówi się tam po hiszpańsku?"),
        ("no_water", "Does it touch the Pacific Ocean?", "Czy ma dostęp do morza lub oceanu?"),
        ("no_flags", "Does its flag have a crescent?", "Czy na fladze jest gwiazda?"),
        ("no_numbers", "Is its population over 20 million?", "Czy powierzchnia jest większa niż Polska?"),
        ("no_alphabet", "Does the name have 3 vowels?", "Czy nazwa zaczyna się na literę P?"),
        ("no_blocs", "Was it part of the British Empire?", "Czy należy do Unii Europejskiej?"),
    ]
    for ban_id, en_q, pl_q in bilingual_blocked:
        assert check_text_rule_violation([en_q], [ban_id]) is not None, f"EN missed {ban_id}: {en_q}"
        assert check_text_rule_violation([pl_q], [ban_id]) is not None, f"PL missed {ban_id}: {pl_q}"

    # Safe questions must not false-trigger when continents/hemispheres/neighbors/water are banned
    all_four_geo_bans = ["no_continents", "no_hemispheres", "no_neighbors", "no_water"]
    safe_questions = [
        "Is the dominant religion Islam?",
        "Does it use the Euro as currency?",
        "Do cars drive on the left side?",
        "Was the capital founded before 1500?",
        "Czy obowiązuje tam ruch lewostronny?",
    ]
    for q in safe_questions:
        assert check_text_rule_violation([q], all_four_geo_bans) is None, f"False positive for: {q}"

    # Country names containing "Africa" (e.g. South Africa / Central African Republic) should not trigger no_continents
    assert check_text_rule_violation(["Did it trade with South Africa?"], ["no_continents"]) is None


def test_starting_clue_is_spoiler_free_and_respects_bans():
    candidates = [
        SERVER_DIR / "data" / "country_facts.sqlite",
        SERVER_DIR.parent / "data" / "country_facts.sqlite",
        Path("/home/melzak/dev/Countrydle/data/country_facts.sqlite"),
    ]
    db_path = next((p for p in candidates if p.exists()), None)
    if db_path is None:
        return

    for country_name in ("Poland", "Japan", "Brazil", "Australia"):
        clue = generate_starting_clue(
            country_name,
            ("no_flags", "no_languages", "no_numbers"),
            seed="test-clue-seed",
            db_path=db_path,
        )
        assert clue is not None
        assert country_name.casefold() not in clue.casefold()
        assert "flag" not in clue.casefold()
        assert "language" not in clue.casefold()
        assert "population" not in clue.casefold()
        assert "area" not in clue.casefold()


def _maybe_pytest_anyio(fn):
    try:
        import pytest
        return pytest.mark.anyio(fn)
    except ImportError:
        return fn


@_maybe_pytest_anyio
async def test_world_challenge_endpoints_behavior(async_client, monkeypatch):
    from countrydle.local_planner import QuestionPlan
    from db import get_db
    from app import app
    from world_challenge import routes as wc_routes
    from users.utils import get_current_or_guest_user

    countries = [
        SimpleNamespace(id=1, name="Poland", official_name="Republic of Poland"),
        SimpleNamespace(id=2, name="Japan", official_name="Japan"),
        SimpleNamespace(id=3, name="Brazil", official_name="Federative Republic of Brazil"),
    ]

    class FakeCountryRepo:
        def __init__(self, _session):
            pass

        async def get_all_countries(self):
            return countries

        async def get(self, cid: int):
            return next((c for c in countries if c.id == cid), None)

    class FakeCountrydleRepo:
        def __init__(self, _session):
            pass

        async def get_today_country(self):
            return SimpleNamespace(country_id=1)

    class FakeSession:
        async def commit(self):
            return None

        async def rollback(self):
            return None

    async def override_db():
        yield FakeSession()

    async def override_user():
        return None

    monkeypatch.setattr(wc_routes, "CountryRepository", FakeCountryRepo)
    monkeypatch.setattr(wc_routes, "CountrydleRepository", FakeCountrydleRepo)
    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_or_guest_user] = override_user

    try:
        presets_res = await async_client.get("/world-challenge/presets")
        assert presets_res.status_code == 200
        assert len(presets_res.json()) == 10

        # Session with Fog of War + No Compass Hints + No Continents (blind_cartographer)
        sess_res = await async_client.get("/world-challenge/session?seed=testseed1&preset=blind_cartographer")
        assert sess_res.status_code == 200
        sess = sess_res.json()
        assert sess["preset_id"] == "blind_cartographer"
        assert sess["auto_map_disabled"] is True
        assert sess["compass_hints_disabled"] is True
        token = sess["token"]

        # 1. Banned AST question is blocked without executing local plan
        monkeypatch.setattr(
            wc_routes,
            "analyze_question_for_local_plan",
            lambda _q: QuestionPlan(
                original_question="Is it in Europe?",
                valid=True,
                supported=True,
                improved_question="Is the country in Europe?",
                explanation=None,
                plan={"operator": "contains", "left": {"entity": "target_country", "relation": "continent"}, "right": {"value": "Europe"}},
            ),
        )
        blocked_res = await async_client.post(
            "/world-challenge/question",
            json={"token": token, "question": "Is it in Europe?", "questions_asked": 0, "guesses_made": 0},
        )
        assert blocked_res.status_code == 200
        blocked_data = blocked_res.json()
        assert blocked_data["valid"] is False
        assert blocked_data["rule_violation"]["rule_id"] == "no_continents"

        # 2. Unsupported fallback banned question is blocked BEFORE RAG fallback
        monkeypatch.setattr(
            wc_routes,
            "analyze_question_for_local_plan",
            lambda _q: QuestionPlan(
                original_question="Was it part of Western Europe?",
                valid=True,
                supported=False,
                improved_question="Was the country part of Western Europe?",
                explanation=None,
                plan=None,
            ),
        )
        fb_blocked = await async_client.post(
            "/world-challenge/question",
            json={"token": token, "question": "Was it part of Western Europe?", "questions_asked": 0, "guesses_made": 0},
        )
        assert fb_blocked.status_code == 200
        assert fb_blocked.json()["rule_violation"]["rule_id"] == "no_continents"

        # 3. Allowed question succeeds and Fog of War disables map_highlight
        monkeypatch.setattr(
            wc_routes,
            "analyze_question_for_local_plan",
            lambda _q: QuestionPlan(
                original_question="Does it drive on the left?",
                valid=True,
                supported=True,
                improved_question="Does the country drive on the left?",
                explanation=None,
                plan={"operator": "equals", "left": {"entity": "target_country", "relation": "driving_side"}, "right": {"value": "left"}},
            ),
        )
        monkeypatch.setattr(
            wc_routes,
            "execute_local_plan",
            lambda _plan, _name, _iq: SimpleNamespace(
                question="Does the country drive on the left?",
                answer=False,
                explanation="The country drives on the right.",
                clarification="The country does not drive on the left.",
                relation="driving_side",
                fact_provenance=[],
                map_highlight={"supported": True, "matched": ["Japan"], "eliminated": ["Poland"]},
            ),
        )
        ok_res = await async_client.post(
            "/world-challenge/question",
            json={"token": token, "question": "Does it drive on the left?", "questions_asked": 0, "guesses_made": 0},
        )
        assert ok_res.status_code == 200
        ok_data = ok_res.json()
        assert ok_data["valid"] is True
        assert ok_data["answer"] is False
        assert ok_data["map_highlight"]["supported"] is False

        # 4. Wrong guess under No Compass Hints strips distance/bearing
        payload = verify_challenge_token(token)
        wrong_country = next(c for c in countries if c.id != payload.country_id)
        guess_res = await async_client.post(
            "/world-challenge/guess",
            json={"token": token, "country_id": wrong_country.id, "guess": wrong_country.name, "questions_asked": 1, "guesses_made": 0},
        )
        assert guess_res.status_code == 200
        guess_data = guess_res.json()
        assert guess_data["answer"] is False
        assert guess_data["distance_km"] is None
        assert guess_data["bearing_direction"] is None

        # 5. Sudden Death ends immediately on first wrong guess
        one_shot_res = await async_client.get("/world-challenge/session?seed=oneshot1&preset=one_shot")
        assert one_shot_res.status_code == 200
        one_shot = one_shot_res.json()
        one_shot_payload = verify_challenge_token(one_shot["token"])
        wrong_for_os = next(c for c in countries if c.id != one_shot_payload.country_id)
        os_guess = await async_client.post(
            "/world-challenge/guess",
            json={"token": one_shot["token"], "country_id": wrong_for_os.id, "guess": wrong_for_os.name, "questions_asked": 0, "guesses_made": 0},
        )
        assert os_guess.status_code == 200
        os_data = os_guess.json()
        assert os_data["is_game_over"] is True
        assert os_data["won"] is False
        assert os_data["target_country"]["id"] == one_shot_payload.country_id
    finally:
        app.dependency_overrides.clear()


if __name__ == "__main__":
    test_presets_and_chaos_roulette_determinism_and_invariants()
    test_token_roundtrip_and_tamper_rejection()
    test_plan_rule_violation_blocks_all_nine_bans_and_allows_direct_name()
    test_bilingual_text_rule_guard_en_and_pl_and_safe_negatives()
    test_starting_clue_is_spoiler_free_and_respects_bans()
    print("world_challenge standalone unit checks: PASSED")
