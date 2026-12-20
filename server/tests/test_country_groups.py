"""Tests for cultural, regional, and language-family country groups in Countrydle."""

from __future__ import annotations

import pathlib
import shutil
import sqlite3

import pytest

from countrydle import local_answering, local_planner
from countrydle.answering.db import preload_list_relations
from countrydle.local_answering import execute_local_plan
from countrydle.template_compiler import compile_template_plan
from scripts.country_additions import (
    ADDITIONAL_SUBREGION_GROUPS,
    CULTURAL_GROUP_MEMBERS,
    provision_country_additions,
    provision_country_groups,
)
from world_challenge.rule_guard import check_plan_rule_violation


_TEST_DIR = pathlib.Path(__file__).resolve().parent
_DATA_DIR = _TEST_DIR.parent / "data" if (_TEST_DIR.parent / "data").exists() else _TEST_DIR.parents[1] / "data"
_SOURCE_DB = _DATA_DIR / "country_facts.sqlite"


@pytest.fixture
def provisioned_db(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> pathlib.Path:
    if not _SOURCE_DB.exists():
        pytest.skip("Countrydle local SQLite KB is missing")
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    db_path = data_dir / "country_facts.sqlite"
    shutil.copy2(_SOURCE_DB, db_path)
    provision_country_additions(data_dir)
    monkeypatch.setattr(local_answering, "DEFAULT_DB_PATH", db_path)
    return db_path


def _group_members(conn: sqlite3.Connection, table: str, col: str, group_name: str) -> set[str]:
    return {
        row[0]
        for row in conn.execute(
            f"SELECT c.app_country_name FROM countries c JOIN {table} g ON c.id = g.country_id WHERE g.{col} = ?",
            (group_name,),
        )
    }


def test_provision_country_groups_is_idempotent_and_exact(provisioned_db: pathlib.Path):
    with sqlite3.connect(provisioned_db) as conn:
        inserted_again = provision_country_groups(conn)
        assert inserted_again == 0

        slavic = _group_members(conn, "country_cultural_groups", "group_name", "Slavic")
        arab = _group_members(conn, "country_cultural_groups", "group_name", "Arab")
        turkic = _group_members(conn, "country_cultural_groups", "group_name", "Turkic")
        latin_america = _group_members(conn, "country_subregions", "subregion_name", "Latin America")
        sub_saharan = _group_members(conn, "country_subregions", "subregion_name", "Sub-Saharan Africa")
        scandinavia = _group_members(conn, "country_subregions", "subregion_name", "Scandinavia")
        nordic = _group_members(conn, "country_subregions", "subregion_name", "Nordic countries")
        visegrad = _group_members(conn, "country_subregions", "subregion_name", "Visegrad Group")
        gcc = _group_members(conn, "country_subregions", "subregion_name", "GCC")
        dach = _group_members(conn, "country_subregions", "subregion_name", "DACH")

    assert slavic == set(CULTURAL_GROUP_MEMBERS["Slavic"])
    assert len(slavic) == 13
    assert {"Hungary", "Romania", "Lithuania", "Estonia", "Albania", "Kosovo", "Greece"}.isdisjoint(slavic)

    assert arab == set(CULTURAL_GROUP_MEMBERS["Arab"])
    assert len(arab) == 22
    assert {"Iran", "Turkey", "Israel", "Afghanistan", "Pakistan"}.isdisjoint(arab)

    assert turkic == set(CULTURAL_GROUP_MEMBERS["Turkic"])
    assert len(turkic) == 6
    assert {"Iran", "Hungary", "Mongolia"}.isdisjoint(turkic)

    assert latin_america == set(ADDITIONAL_SUBREGION_GROUPS["Latin America"])
    assert len(latin_america) == 20
    assert {"Belize", "Jamaica", "Guyana", "Suriname", "United States", "Spain"}.isdisjoint(latin_america)

    assert sub_saharan == set(ADDITIONAL_SUBREGION_GROUPS["Sub-Saharan Africa"])
    assert len(sub_saharan) == 48
    assert {"Algeria", "Egypt", "Libya", "Morocco", "Sudan", "Tunisia"}.isdisjoint(sub_saharan)

    assert scandinavia == {"Denmark", "Norway", "Sweden"}
    assert nordic == {"Denmark", "Finland", "Iceland", "Norway", "Sweden"}
    assert visegrad == {"Czech Republic", "Hungary", "Poland", "Slovakia"}
    assert gcc == {"Bahrain", "Kuwait", "Oman", "Qatar", "Saudi Arabia", "United Arab Emirates"}
    assert dach == {"Austria", "Germany", "Switzerland"}


@pytest.mark.parametrize(
    "question, expected_country, expected_answer, other_country, other_answer, expected_matched_count",
    [
        # Cultural groups
        ("Is it a Slavic country?", "Poland", True, "Hungary", False, 13),
        ("Czy to kraj słowiański?", "Ukraine", True, "Romania", False, 13),
        ("Is it an Arab country?", "Morocco", True, "Iran", False, 22),
        ("Czy to kraj arabski?", "Somalia", True, "Turkey", False, 22),
        ("Is it in the Arab League?", "Egypt", True, "Israel", False, 22),
        ("Is it a Turkic country?", "Kazakhstan", True, "Iran", False, 6),
        ("Czy to kraj tureckojęzyczny?", "Turkey", True, "Hungary", False, 6),
        # Geographic groups (existing + new)
        ("Is it a Nordic country?", "Finland", True, "Estonia", False, 5),
        ("Czy to kraj nordycki?", "Iceland", True, "Germany", False, 5),
        ("Is it a Scandinavian country?", "Sweden", True, "Finland", False, 3),
        ("Czy to kraj skandynawski?", "Denmark", True, "Iceland", False, 3),
        ("Is it a Balkan country?", "Croatia", True, "Hungary", False, None),
        ("Czy to kraj bałkański?", "Greece", True, "Poland", False, None),
        ("Is it a Baltic country?", "Estonia", True, "Finland", False, 3),
        ("Czy to kraj bałtycki?", "Lithuania", True, "Belarus", False, 3),
        ("Is it in Latin America?", "Brazil", True, "Belize", False, 20),
        ("Is it a Latin American country?", "Haiti", True, "Jamaica", False, 20),
        ("Czy leży w Ameryce Łacińskiej?", "Mexico", True, "United States", False, 20),
        ("Is it in Sub-Saharan Africa?", "Nigeria", True, "Egypt", False, 48),
        ("Czy leży w Afryce Subsaharyjskiej?", "Kenya", True, "Morocco", False, 48),
        ("Is it in the Visegrad Group?", "Hungary", True, "Austria", False, 4),
        ("Czy należy do Grupy Wyszehradzkiej?", "Poland", True, "Germany", False, 4),
        ("Is it in the GCC?", "Qatar", True, "Iraq", False, 6),
        ("Czy należy do DACH?", "Switzerland", True, "France", False, 3),
        ("Is it in Benelux?", "Belgium", True, "France", False, 3),
        ("Is it in the Caucasus?", "Georgia", True, "Turkey", False, 3),
        ("Is it in the British Isles?", "Ireland", True, "France", False, 2),
        ("Is it an Iberian country?", "Andorra", True, "France", False, 3),
        ("Is it a Polynesian country?", "Samoa", True, "Fiji", False, 5),
        ("Is it a Melanesian country?", "Fiji", True, "Samoa", False, 6),
        ("Is it a Micronesian country?", "Palau", True, "Samoa", False, 5),
        # Post-Soviet via USSR historical_union
        ("Is it a post-Soviet country?", "Estonia", True, "Poland", False, 15),
        ("Czy to kraj poradziecki?", "Kazakhstan", True, "Finland", False, 15),
    ],
)
def test_group_questions_compile_execute_and_highlight(
    provisioned_db: pathlib.Path,
    question: str,
    expected_country: str,
    expected_answer: bool,
    other_country: str,
    other_answer: bool,
    expected_matched_count: int | None,
):
    compiled = compile_template_plan(question)
    assert compiled is not None, f"Template failed to compile: {question}"
    plan, improved = compiled

    ans_pos = execute_local_plan(plan, expected_country, improved)
    assert ans_pos is not None
    assert ans_pos.answer is expected_answer
    assert ans_pos.clarification
    assert ans_pos.explanation
    assert ans_pos.map_highlight is not None
    assert ans_pos.map_highlight["supported"] is True
    assert expected_country in ans_pos.map_highlight["matched"]
    assert other_country in ans_pos.map_highlight["eliminated"]
    if expected_matched_count is not None:
        assert len(ans_pos.map_highlight["matched"]) == expected_matched_count

    ans_neg = execute_local_plan(plan, other_country, improved)
    assert ans_neg is not None
    assert ans_neg.answer is other_answer
    assert ans_neg.clarification
    assert ans_neg.explanation


@pytest.mark.parametrize(
    "question, family, true_country, false_country",
    [
        ("Does it speak a Romance language?", "Romance", "Brazil", "Poland"),
        ("Is it a Romance-speaking country?", "Romance", "Romania", "Germany"),
        ("Czy w tym kraju mówi się językiem romańskim?", "Romance", "France", "Hungary"),
        ("Does it speak a Germanic language?", "Germanic", "Sweden", "France"),
        ("Is it a Germanic-speaking country?", "Germanic", "South Africa", "Spain"),
        ("Czy w tym kraju mówi się językiem germańskim?", "Germanic", "Germany", "Poland"),
        ("Does it speak a Slavic language?", "Slavic", "Serbia", "Romania"),
        ("Is it a Slavic-speaking country?", "Slavic", "Poland", "Hungary"),
        ("Czy językiem urzędowym jest język słowiański?", "Slavic", "Ukraine", "Lithuania"),
        ("Czy to kraj słowiańskojęzyczny?", "Slavic", "Croatia", "Albania"),
    ],
)
def test_language_family_questions(
    provisioned_db: pathlib.Path,
    question: str,
    family: str,
    true_country: str,
    false_country: str,
):
    compiled = compile_template_plan(question)
    assert compiled is not None, f"Failed to compile: {question}"
    plan, improved = compiled

    ans_true = execute_local_plan(plan, true_country, improved)
    assert ans_true is not None
    assert ans_true.answer is True
    assert ans_true.clarification == f"The country has an official {family} language."
    assert ans_true.map_highlight is not None
    assert ans_true.map_highlight["supported"] is True
    assert true_country in ans_true.map_highlight["matched"]
    assert false_country in ans_true.map_highlight["eliminated"]

    ans_false = execute_local_plan(plan, false_country, improved)
    assert ans_false is not None
    assert ans_false.answer is False
    assert ans_false.clarification == f"The country does not have an official {family} language."
    # Concise negative explanation instead of repeating the country's languages once per OR branch
    assert ans_false.explanation.count("official language") <= 1
    assert "None of those languages" in ans_false.explanation


def test_unsupported_cultural_groups_stay_fallback(provisioned_db: pathlib.Path):
    # Preserve accept-010 & country_planner_release.json ("Germanic cultural sphere" -> fallback)
    for question in (
        "Does this country belong to the Germanic cultural sphere?",
        "Is this country part of the Germanic cultural world?",
        "Is it a Germanic country?",
        "Is it a Celtic country?",
        "Is it a Francophone country?",
        "Is it an Anglophone country?",
    ):
        assert compile_template_plan(question) is None

    for unsupported_group in ("Germanic", "Celtic", "Francophone", "Anglophone"):
        plan = {
            "operator": "contains",
            "left": {"entity": "target_country", "relation": "cultural_group"},
            "right": {"value": unsupported_group},
        }
        assert execute_local_plan(plan, "Germany", f"Is it a {unsupported_group} country?") is None


def test_minimal_sqlite_without_cultural_groups_table_does_not_crash(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "minimal.sqlite"
    with sqlite3.connect(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE countries (
                id INTEGER PRIMARY KEY, app_country_name TEXT, official_name TEXT,
                cca2 TEXT, cca3 TEXT, region TEXT, subregion TEXT, capital TEXT,
                population INTEGER, area_km2 REAL, latitude REAL, longitude REAL,
                min_latitude REAL, max_latitude REAL, min_longitude REAL, max_longitude REAL,
                is_island INTEGER, driving_side TEXT, government_type TEXT, dominant_religion TEXT
            );
            CREATE TABLE country_continents (country_id INTEGER, continent TEXT);
            CREATE TABLE country_regions (country_id INTEGER, region_name TEXT);
            CREATE TABLE country_subregions (country_id INTEGER, subregion_name TEXT);
            CREATE TABLE country_borders (country_id INTEGER, border_country_name TEXT, border_cca3 TEXT);
            CREATE TABLE country_water_access (country_id INTEGER, water_body TEXT);
            CREATE TABLE country_currencies (country_id INTEGER, currency_code TEXT, currency_name TEXT, currency_symbol TEXT);
            CREATE TABLE country_languages (country_id INTEGER, language_code TEXT, language_name TEXT);
            CREATE TABLE country_memberships (country_id INTEGER, organization TEXT);
            CREATE TABLE country_major_rivers (country_id INTEGER, river_name TEXT);
            CREATE TABLE country_flag_colors (country_id INTEGER, color TEXT);
            CREATE TABLE country_flag_symbols (country_id INTEGER, symbol TEXT);
            CREATE TABLE country_historical_unions (country_id INTEGER, union_name TEXT);
            CREATE TABLE country_hemispheres (country_id INTEGER, hemisphere TEXT);
            INSERT INTO countries (id, app_country_name, cca3) VALUES (1, 'Poland', 'POL');
            INSERT INTO country_continents VALUES (1, 'Europe');
            """
        )
        conn.row_factory = sqlite3.Row
        cache = preload_list_relations(conn, {"cultural_group", "continent"}, [1])
        assert cache[(1, "cultural_group")] == []
        assert cache[(1, "continent")] == ["Europe"]

    monkeypatch.setattr(local_answering, "DEFAULT_DB_PATH", db_path)
    plan = compile_template_plan("Is it a Slavic country?")[0]
    assert execute_local_plan(plan, "Poland", "Is it a Slavic country?") is None


def test_world_challenge_rules_respect_new_groups():
    slavic_plan = compile_template_plan("Is it a Slavic country?")[0]
    nordic_plan = compile_template_plan("Is it a Nordic country?")[0]
    slavic_lang_plan = compile_template_plan("Is it a Slavic-speaking country?")[0]
    romance_lang_plan = compile_template_plan("Does it speak a Romance language?")[0]

    assert check_plan_rule_violation(slavic_plan, ["no_continents"]) is None
    assert check_plan_rule_violation(nordic_plan, ["no_continents"]) is not None
    assert check_plan_rule_violation(slavic_lang_plan, ["no_languages"]) is not None
    assert check_plan_rule_violation(romance_lang_plan, ["no_languages"]) is not None


def test_planner_prompt_documents_groups_and_revises_cache():
    assert local_planner.COUNTRYDLE_PROMPT_REVISION not in {
        "compact-v11-english-output-t1024",
        "compact-v12-groups-english-output-t1024",
    }
    prompt = local_planner.build_planner_prompt("Is it a Slavic country?")
    assert "cultural_group" in prompt
    assert "Latin America" in prompt
    assert "Sub-Saharan Africa" in prompt
    assert "outside Romance, Germanic, and Slavic official languages" in prompt
    assert "Never use\n  exists(continent)" in prompt


@pytest.mark.parametrize(
    "question, true_country, false_country",
    [
        ("Do they speak a germanic lenguage?", "Germany", "Sri Lanka"),
        ("Do tehy speak a germanic langauge?", "Sweden", "Sri Lanka"),
        ("Does the country speak an official Germanic language?", "Germany", "Sri Lanka"),
    ],
)
def test_language_family_typos_and_official_modifier(
    provisioned_db: pathlib.Path,
    question: str,
    true_country: str,
    false_country: str,
):
    compiled = compile_template_plan(question)
    assert compiled is not None, f"Failed to compile: {question}"
    plan, improved = compiled

    ans_true = execute_local_plan(plan, true_country, improved)
    assert ans_true is not None and ans_true.answer is True
    assert ans_true.clarification == "The country has an official Germanic language."

    ans_false = execute_local_plan(plan, false_country, improved)
    assert ans_false is not None and ans_false.answer is False
    assert ans_false.clarification == "The country does not have an official Germanic language."


@pytest.mark.parametrize(
    "question, expected_org, true_country, false_country",
    [
        ("Is this a commonwealth country?", "Commonwealth", "Sri Lanka", "Poland"),
        ("Is it a NATO country?", "NATO", "Poland", "Switzerland"),
        ("Is it an OPEC country?", "OPEC", "Saudi Arabia", "Poland"),
        ("Does it belong to the African Union?", "AU", "Kenya", "France"),
    ],
)
def test_membership_country_templates(
    provisioned_db: pathlib.Path,
    question: str,
    expected_org: str,
    true_country: str,
    false_country: str,
):
    compiled = compile_template_plan(question)
    assert compiled is not None, f"Failed to compile: {question}"
    plan, improved = compiled
    assert plan[0]["left"]["relation"] == "membership"
    assert plan[0]["right"]["value"] == expected_org

    ans_true = execute_local_plan(plan, true_country, improved)
    assert ans_true is not None and ans_true.answer is True
    assert ans_true.map_highlight is not None and ans_true.map_highlight["supported"] is True
    assert true_country in ans_true.map_highlight["matched"]
    assert false_country in ans_true.map_highlight["eliminated"]

    ans_false = execute_local_plan(plan, false_country, improved)
    assert ans_false is not None and ans_false.answer is False


def test_au_identity_not_hijacked_by_membership():
    compiled = compile_template_plan("Is it AU?")
    assert compiled is None or compiled[0][0]["left"]["relation"] != "membership"


def test_exists_continent_rejected_by_validator_and_clarification():
    from countrydle.answering.clarifications import generate_plan_clarification

    bad_plan = {"operator": "exists", "left": {"entity": "target_country", "relation": "continent"}}
    with pytest.raises(ValueError, match=r"exists\(continent\)"):
        local_planner._validate_country_plan(bad_plan, "Is this country on a standard geological continent?")

    assert generate_plan_clarification(bad_plan, True) is None

