"""Regression tests for South/North America vs. Americas alias and template resolution."""

from __future__ import annotations

import pathlib

import pytest

from countrydle import local_answering
from countrydle.answering.geo_aliases import (
    GEOGRAPHIC_AREA_ALIASES,
    REGION_ALIASES,
    SUBREGION_ALIASES,
)
from countrydle.local_answering import execute_local_plan, try_answer_locally
from countrydle.template_compiler import compile_template_plan

_TEST_DIR = pathlib.Path(__file__).resolve().parent
_DATA_DIR = _TEST_DIR.parent / "data" if (_TEST_DIR.parent / "data").exists() else _TEST_DIR.parents[1] / "data"
_SOURCE_DB = _DATA_DIR / "country_facts.sqlite"


@pytest.fixture(autouse=True)
def _use_source_kb(monkeypatch: pytest.MonkeyPatch):
    if not _SOURCE_DB.exists():
        pytest.skip("Countrydle local SQLite KB is missing")
    monkeypatch.setattr(local_answering, "DEFAULT_DB_PATH", _SOURCE_DB)


def test_region_aliases_do_not_collapse_north_or_south_america():
    assert "north america" not in REGION_ALIASES
    assert "south america" not in REGION_ALIASES
    assert SUBREGION_ALIASES["north america"] == "North America"
    assert SUBREGION_ALIASES["south america"] == "South America"
    assert GEOGRAPHIC_AREA_ALIASES["north america"] == "North America"
    assert GEOGRAPHIC_AREA_ALIASES["south america"] == "South America"
    assert GEOGRAPHIC_AREA_ALIASES["americas"] == "Americas"


@pytest.mark.parametrize(
    ("question", "target", "expected_answer", "expected_question", "expected_relation"),
    [
        ("does it belong to South America?", "Colombia", True, "Is the country in South America?", "continent"),
        ("is it located in South America?", "Colombia", True, "Is the country in South America?", "continent"),
        ("is this country located in south america?", "Colombia", True, "Is the country in South America?", "continent"),
        ("is it part of South America?", "Colombia", True, "Is the country in South America?", "continent"),
        ("is it in south america?", "Colombia", True, "Is the country in South America?", "continent"),
        ("does it belong to North America?", "Colombia", False, "Is the country in North America?", "continent"),
        ("is it located in North America?", "Colombia", False, "Is the country in North America?", "continent"),
        ("is it part of North America?", "Colombia", False, "Is the country in North America?", "continent"),
        ("does it belong to North America?", "United States", True, "Is the country in North America?", "continent"),
        ("does it belong to South America?", "United States", False, "Is the country in South America?", "continent"),
        ("does it belong to North America?", "Costa Rica", True, "Is the country in North America?", "continent"),
        ("does it belong to South America?", "Panama", False, "Is the country in South America?", "continent"),
        ("is it located in the Americas?", "Colombia", True, "Is the country in the Americas?", "continent"),
        ("does it belong to the Americas?", "Colombia", True, "Is the country in the Americas?", "continent"),
        ("is it located in the Americas?", "Germany", False, "Is the country in the Americas?", "continent"),
        ("is it located in Eurasia?", "Poland", True, "Is the country in Eurasia?", "continent"),
        ("is it located in Eurasia?", "Colombia", False, "Is the country in Eurasia?", "continent"),
    ],
)
def test_continent_membership_phrasings_compile_and_answer_correctly(
    question: str,
    target: str,
    expected_answer: bool,
    expected_question: str,
    expected_relation: str,
):
    plan, improved = compile_template_plan(question)
    assert plan is not None, f"Expected template plan for {question!r}"
    result = execute_local_plan(plan, target, improved)
    assert result is not None
    assert result.answer is expected_answer
    assert result.question == expected_question
    assert result.relation == expected_relation
    if target == "Colombia" and "South America" in expected_question:
        assert "South America" in result.explanation
        assert "located in Americas" not in result.explanation


def test_direct_answering_keeps_north_and_south_america_distinct():
    res_south = try_answer_locally("is it located in South America?", "Colombia")
    res_north = try_answer_locally("is it located in North America?", "Colombia")
    assert res_south is not None and res_south.answer is True
    assert res_north is not None and res_north.answer is False
