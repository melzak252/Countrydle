"""Regression tests for Factbook dominant-religion parsing and curated repairs."""

from __future__ import annotations

import pathlib
import shutil
import sqlite3

import pytest

from countrydle import local_answering
from countrydle.local_answering import execute_local_plan
from scripts.build_country_facts_sqlite import parse_factbook_dominant_religion
from scripts.country_additions import (
    CURATED_DOMINANT_RELIGION_CORRECTIONS,
    fix_curated_dominant_religions,
    provision_country_additions,
)

_TEST_DIR = pathlib.Path(__file__).resolve().parent
_DATA_DIR = _TEST_DIR.parent / "data" if (_TEST_DIR.parent / "data").exists() else _TEST_DIR.parents[1] / "data"
_SOURCE_DB = _DATA_DIR / "country_facts.sqlite"


def _factbook(text: str) -> dict:
    return {"People and Society": {"Religions": {"text": text}}}


def test_parse_factbook_dominant_religion_no_percentage_order():
    ukraine = (
        "Orthodox (includes the Orthodox Church of Ukraine (OCU), "
        "Ukrainian Autocephalous Orthodox Church (UAOC), and the Ukrainian Orthodox - "
        "Moscow Patriarchate (UOC-MP)), Ukrainian Greek Catholic, Roman Catholic, "
        "Protestant, Muslim, Jewish (2013 est.)"
    )
    assert parse_factbook_dominant_religion(_factbook(ukraine)) == "Orthodox"

    north_korea = (
        "traditionally Buddhist and Confucian, some Christian and syncretic "
        "Chondogyo (Religion of the Heavenly Way)"
    )
    assert parse_factbook_dominant_religion(_factbook(north_korea)) == "Buddhism"


def test_parse_factbook_dominant_religion_strips_numeric_parentheticals():
    venezuela = (
        "Roman Catholic 48.1%, Protestant 31.6% (Evangelical 31.4%, Adventist 0.2%), "
        "Jehovah's Witness 1.4%, African American/umbanda 0.7%, other 0.1%, "
        "believer 3.5%, agnostic 0.1%, atheist, 0.4%, none 13.6%, unspecified 0.6% (2023 est.)"
    )
    assert parse_factbook_dominant_religion(_factbook(venezuela)) == "Catholic"

    dominica = (
        "Roman Catholic 52.7%, Protestant 29.7% (includes Seventh Day Adventist 6.7%, "
        "Pentecostal 6.1%, Baptist 5.2%, Christian Union Church 3.9%, Methodist 2.6%, "
        "Gospel Mission 2.1%, other 3.1%), other 17.6%"
    )
    assert parse_factbook_dominant_religion(_factbook(dominica)) == "Catholic"

    palau = (
        "Roman Catholic 46.9%, Protestant 30.9% (Evangelical 24.6%, Seventh Day Adventist 5%, "
        "other Protestant 1.4%), Modekngei 5.1% (indigenous to Palau), Muslim 4.9%, other 12.3% (2020 est.)"
    )
    assert parse_factbook_dominant_religion(_factbook(palau)) == "Catholic"

    belize = (
        "Roman Catholic 40.1%, Protestant 31.5% (includes Pentecostal 8.4%, "
        "Seventh Day Adventist 5.4%, Anglican 4.7%, Mennonite 3.7%, Baptist 3.6%, "
        "Methodist 2.9%, Nazarene 2.8%), Jehovah's Witness 1.7%, other 10.5%, "
        "unspecified 0.6%, none 15.5% (2010 est.)"
    )
    assert parse_factbook_dominant_religion(_factbook(belize)) == "Mixed"

    el_salvador = (
        "Roman Catholic 43.9%, Protestant 39.6% (Evangelical - unspecified 38.2%, "
        "Evangelical - Methodist 1.3%, Evangelical - Baptist 0.1%), none 16.3%, unspecified 0.2% (2023 est.)"
    )
    assert parse_factbook_dominant_religion(_factbook(el_salvador)) == "Mixed"


def test_parse_factbook_dominant_religion_missing_percent_and_descriptive_parentheticals():
    andorra = "Christian (predominantly Roman Catholic) 89.5, other 8.8%, unaffiliated 1.7% (2020 est.)"
    assert parse_factbook_dominant_religion(_factbook(andorra)) == "Catholic"

    norway = (
        "Church of Norway (Evangelical Lutheran - official) 67.5%, Muslim 3.1%, "
        "Roman Catholic 3.1%, other Christian 3.8%, other 2.6%, unspecified 19.9% (2021 est.)"
    )
    assert parse_factbook_dominant_religion(_factbook(norway)) == "Protestant"

    sweden = (
        "Church of Sweden (Lutheran) 53.9%, other (includes Roman Catholic, Orthodox, "
        "Baptist, Muslim, Jewish, and Buddhist) 8.9%, none or unspecified 37.2% (2021 est.)"
    )
    assert parse_factbook_dominant_religion(_factbook(sweden)) == "Protestant"

    luxembourg = (
        "Christian (predominantly Roman Catholic) 70.6%, Muslim 2.3%, "
        "other (includes Buddhist, folk religions, Hindu, Jewish) 0.4%, unaffiliated 26.7% (2020 est.)"
    )
    assert parse_factbook_dominant_religion(_factbook(luxembourg)) == "Catholic"


def test_parse_factbook_dominant_religion_no_percentage_earliest_alias_fallback():
    mixed_fallback = "Unspecified tradition, Jewish community, Muslim minority"
    assert parse_factbook_dominant_religion(_factbook(mixed_fallback)) == "Judaism"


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


def test_curated_dominant_religions_repaired_and_idempotent(provisioned_db: pathlib.Path):
    with sqlite3.connect(provisioned_db) as conn:
        for cca3, expected in CURATED_DOMINANT_RELIGION_CORRECTIONS.items():
            row = conn.execute(
                "SELECT dominant_religion FROM countries WHERE cca3 = ?",
                (cca3,),
            ).fetchone()
            assert row is not None, f"Missing country row for {cca3}"
            assert row[0] == expected, f"{cca3}: expected {expected}, got {row[0]}"
        assert fix_curated_dominant_religions(conn) == 0


def _religion_plan(value: str) -> dict:
    return {
        "operator": "equals",
        "left": {"entity": "target_country", "relation": "dominant_religion"},
        "right": {"value": value},
    }


def _christianity_plan() -> dict:
    return {
        "operator": "or",
        "conditions": [
            _religion_plan("Catholic"),
            _religion_plan("Orthodox"),
            _religion_plan("Protestant"),
            _religion_plan("Christianity"),
        ],
    }


def test_ukraine_and_curated_countries_local_kb_answers(provisioned_db: pathlib.Path):
    christian_plan = _christianity_plan()
    ukr_christian = execute_local_plan(
        christian_plan, "Ukraine", "Is Christianity the dominant religion?"
    )
    assert ukr_christian is not None
    assert ukr_christian.answer is True

    ukr_orthodox = execute_local_plan(
        _religion_plan("Orthodox"), "Ukraine", "Is Orthodox the dominant religion?"
    )
    assert ukr_orthodox is not None
    assert ukr_orthodox.answer is True

    ukr_islam = execute_local_plan(
        _religion_plan("Islam"), "Ukraine", "Is Islam the dominant religion?"
    )
    assert ukr_islam is not None
    assert ukr_islam.answer is False
    assert "dominant religion in Ukraine is Islam" not in ukr_islam.explanation

    prk_christian = execute_local_plan(
        christian_plan, "North Korea", "Is Christianity the dominant religion?"
    )
    assert prk_christian is not None
    assert prk_christian.answer is False

    for country, religion, expected_ans in (
        ("Andorra", "Catholic", True),
        ("Venezuela", "Catholic", True),
        ("Dominica", "Catholic", True),
        ("Italy", "Catholic", True),
        ("Russia", "Orthodox", True),
        ("Bulgaria", "Orthodox", True),
    ):
        result = execute_local_plan(
            _religion_plan(religion),
            country,
            f"Is {religion} the dominant religion?",
        )
        assert result is not None
        assert result.answer is expected_ans, f"{country} / {religion}: got {result}"


def test_split_denomination_christian_countries_and_non_religious_checks(provisioned_db: pathlib.Path):
    christian_plan = _christianity_plan()

    # All newly repaired Christian countries must match the Christianity umbrella.
    for country in (
        "Germany",
        "France",
        "Belarus",
        "Latvia",
        "Switzerland",
        "North Macedonia",
        "Angola",
        "Democratic Republic of the Congo",
        "Guatemala",
        "Nicaragua",
        "Ethiopia",
        "Cameroon",
        "Rwanda",
        "Australia",
    ):
        res = execute_local_plan(christian_plan, country, "Is Christianity the dominant religion?")
        assert res is not None and res.answer is True, f"{country} should match Christianity umbrella"

    # Mixed-denomination Christian countries must NOT match a single denomination.
    for country in ("Germany", "Latvia", "Switzerland", "Angola", "Guatemala"):
        for denom in ("Catholic", "Protestant", "Orthodox"):
            res = execute_local_plan(_religion_plan(denom), country, f"Is {denom} the dominant religion?")
            assert res is not None and res.answer is False, f"{country} should not be sole {denom}"

    # Belarus and North Macedonia are Orthodox (and match Christianity umbrella).
    for country in ("Belarus", "North Macedonia"):
        res = execute_local_plan(_religion_plan("Orthodox"), country, "Is Orthodox the dominant religion?")
        assert res is not None and res.answer is True, f"{country} should be Orthodox"

    # Majority non-religious countries remain False for the Christianity umbrella.
    for country in ("Estonia", "Czech Republic", "Netherlands", "New Zealand"):
        res = execute_local_plan(christian_plan, country, "Is Christianity the dominant religion?")
        assert res is not None and res.answer is False, f"{country} should remain non-Christian ('No religion')"
