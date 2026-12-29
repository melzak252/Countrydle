"""Regression tests for British Empire historical union facts and idempotent provisioning."""

from __future__ import annotations

import pathlib
import shutil
import sqlite3

import pytest

from countrydle import local_answering
from countrydle.local_answering import execute_local_plan
from scripts.country_additions import (
    CURATED_HISTORICAL_UNION_ADDITIONS,
    fix_curated_historical_unions,
    provision_country_additions,
)
from scripts.populate_country_flags_and_history import HISTORICAL_UNIONS

_TEST_DIR = pathlib.Path(__file__).resolve().parent
_DATA_DIR = (
    _TEST_DIR.parent / "data"
    if (_TEST_DIR.parent / "data").exists()
    else _TEST_DIR.parents[1] / "data"
)
_SOURCE_DB = _DATA_DIR / "country_facts.sqlite"

EXCLUDED_CCA3 = ("ETH", "ERI", "LBY", "AFG", "NPL", "BTN", "TGO", "NAM")

ADDED_COUNTRIES = (
    "Sudan",
    "South Sudan",
    "United States",
    "Sierra Leone",
    "Gambia",
    "Lesotho",
    "Eswatini",
    "Brunei",
    "Bahrain",
    "Qatar",
    "United Arab Emirates",
    "Iraq",
    "Jordan",
    "Israel",
    "Palestine",
    "Yemen",
    "Somalia",
    "Cameroon",
    "Oman",
)

EXCLUDED_COUNTRIES = (
    "Ethiopia",
    "Eritrea",
    "Libya",
    "Afghanistan",
    "Nepal",
    "Bhutan",
    "Togo",
    "Namibia",
)


def _british_empire_plan() -> dict:
    return {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "historical_union"},
        "right": {"value": "British Empire"},
    }


def test_british_empire_script_list_integrity():
    members = HISTORICAL_UNIONS["British Empire"]
    assert len(members) == len(set(members)), "Duplicate cca3 codes in HISTORICAL_UNIONS['British Empire']"
    assert len(members) == 69

    expected_additions = set(CURATED_HISTORICAL_UNION_ADDITIONS["British Empire"])
    assert expected_additions.issubset(set(members))

    for cca3 in EXCLUDED_CCA3:
        assert cca3 not in members, f"{cca3} must remain excluded from British Empire"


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


def test_curated_historical_unions_idempotent_and_count(provisioned_db: pathlib.Path):
    with sqlite3.connect(provisioned_db) as conn:
        assert fix_curated_historical_unions(conn) == 0
        count = conn.execute(
            "SELECT COUNT(*) FROM country_historical_unions WHERE union_name = 'British Empire'"
        ).fetchone()[0]
        assert count == 69


@pytest.mark.parametrize("country_name", ADDED_COUNTRIES)
def test_british_empire_added_countries_answer_true(
    provisioned_db: pathlib.Path,
    country_name: str,
):
    result = execute_local_plan(
        _british_empire_plan(),
        country_name,
        "Was it part of the British Empire?",
    )
    assert result is not None
    assert result.answer is True


@pytest.mark.parametrize("country_name", EXCLUDED_COUNTRIES)
def test_british_empire_excluded_countries_answer_false(
    provisioned_db: pathlib.Path,
    country_name: str,
):
    result = execute_local_plan(
        _british_empire_plan(),
        country_name,
        "Was it part of the British Empire?",
    )
    assert result is not None
    assert result.answer is False
