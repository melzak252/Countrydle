import asyncio
import json
import sqlite3
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

SERVER_DIR = Path(__file__).resolve().parents[1]
if str(SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(SERVER_DIR))

from countydle import _player_question_display
import countydle.utils as cutils
from countydle.utils import (
    LOCAL_CONFIG,
    _build_county_fallback_clarification,
    _build_county_local_clarification,
)
from db.models import CountydleQuestion
from db.repositories.countydle import CountydleQuestionRepository
from schemas.countydle import EnglishCountyQuestionCreate, EnglishCountyQuestionEnhanced
from local_kb_question import QuestionPlan, execute_plan


class _FakeSession:
    def add(self, model):
        self.model = model

    async def flush(self):
        self.model.id = 1

ENTITIES_JSON = SERVER_DIR / "regional_symbols" / "data" / "england_counties" / "entities.json"
SQLITE_PATH = SERVER_DIR / "data" / "english_county_facts.sqlite"


def _make_plan(original_question: str, ast: dict) -> QuestionPlan:
    return QuestionPlan(
        original_question=original_question,
        valid=True,
        supported=True,
        improved_question=original_question,
        explanation="test",
        plan=ast,
    )


def test_countydle_local_clarification_preserves_target_and_answer_polarity():
    question = "Does it border Wales?"
    ast = {
        "operator": "contains_exact",
        "left": {"entity": "target_county", "relation": "borders_country"},
        "right": {"value": "Wales"},
    }
    plan = _make_plan(question, ast)

    assert _build_county_local_clarification(plan, True, "Cornwall") == (
        "The county borders Wales."
    )
    assert _build_county_local_clarification(plan, False, "Cornwall") == (
        "The county does not border Wales."
    )

    assert _build_county_local_clarification(plan, None, "Cornwall") is None


def test_countydle_clarification_omits_unrelated_subjects_and_unasked_counts():
    unrelated_subject = _make_plan(
        "Is Devon coastal?",
        {
            "operator": "equals",
            "left": {"entity": "Devon", "relation": "is_coastal"},
            "right": {"value": 1},
        },
    )
    unasked_count = _make_plan(
        "Does it have a large population?",
        {
            "operator": "greater_than",
            "left": {"entity": "target_county", "relation": "population"},
            "right": {"value": 500000},
        },
    )
    target_name = _make_plan(
        "Is its name Cornwall?",
        {
            "operator": "equals",
            "left": {"entity": "target_county", "relation": "name"},
            "right": {"value": "Cornwall"},
        },
    )

    other_name = _make_plan(
        "Is its name Yorkshire?",
        {
            "operator": "equals",
            "left": {"entity": "target_county", "relation": "name"},
            "right": {"value": "Yorkshire"},
        },
    )
    partial_county_town = _make_plan(
        "Does its county town contain York?",
        {
            "operator": "contains_partial",
            "left": {"entity": "target_county", "relation": "county_town"},
            "right": {"value": "York"},
        },
    )

    contains_county_town = _make_plan(
        "Does its county town contain York?",
        {
            "operator": "contains",
            "left": {"entity": "target_county", "relation": "county_town"},
            "right": {"value": "York"},
        },
    )
    asked_count = _make_plan(
        "Does it have a population greater than 500,000?",
        {
            "operator": "greater_than",
            "left": {"entity": "target_county", "relation": "population"},
            "right": {"value": 500000},
        },
    )

    assert _build_county_local_clarification(
        partial_county_town, True, "Cornwall"
    ) is None
    assert _build_county_local_clarification(asked_count, True, "Cornwall") == (
        "The county's population is greater than 500000."
    )

    assert _build_county_local_clarification(unrelated_subject, True, "Cornwall") is None
    assert _build_county_local_clarification(unasked_count, True, "Cornwall") is None
    assert _build_county_local_clarification(target_name, True, "Cornwall") is None
    assert _build_county_local_clarification(
        other_name, False, "Cornwall"
    ) is None
    assert _build_county_local_clarification(
        contains_county_town, True, "Cornwall"
    ) is None


def test_countydle_fallback_clarification_uses_only_safe_target_propositions():
    assert _build_county_fallback_clarification(
        "Does it border Devon?", True, "Cornwall"
    ) == "The county borders Devon."
    assert _build_county_fallback_clarification(
        "Does it border Devon?", False, "Cornwall"
    ) == "The county does not border Devon."
    assert _build_county_fallback_clarification(
        "Does Devon border it?", True, "Cornwall"
    ) is None
    assert _build_county_fallback_clarification(
        "Is it north of Devon and west of Cornwall?", True, "Cornwall"
    ) is None
    assert _build_county_fallback_clarification(
        "What is its population?", True, "Cornwall"
    ) is None

    assert _build_county_fallback_clarification(
        "Does it have more than 500,000 residents?", True, "Cornwall"
    ) == "The county has more than 500,000 residents."
    assert _build_county_fallback_clarification(
        "Does it have more than 500,000 residents?", False, "Cornwall"
    ) == "The county does not have more than 500,000 residents."
    assert _build_county_fallback_clarification(
        "Does it not border Devon?", False, "Cornwall"
    ) is None
    assert _build_county_fallback_clarification(
        "Does it border Devon?", None, "Cornwall"
    ) is None


def test_local_answer_flow_stores_county_clarification(monkeypatch):
    class FakeCountyRepository:
        def __init__(self, session):
            pass

        async def get(self, county_id):
            return SimpleNamespace(name="Cornwall")

    plan = _make_plan(
        "Does it border Wales?",
        {
            "operator": "contains_exact",
            "left": {"entity": "target_county", "relation": "borders_country"},
            "right": {"value": "Wales"},
        },
    )
    monkeypatch.setattr(cutils, "EnglishCountyRepository", FakeCountyRepository)
    monkeypatch.setattr(cutils, "analyze_question", lambda *args, **kwargs: plan)
    monkeypatch.setattr(
        cutils,
        "execute_plan",
        lambda *args, **kwargs: SimpleNamespace(
            question="Does it border Wales?",
            answer=True,
            explanation="Private local fact.",
            relations=["borders_country"],
            map_highlight=None,
        ),
    )

    question, _ = asyncio.run(
        cutils.analyze_and_answer_locally(
            "Does it border Wales?",
            SimpleNamespace(id=1, county_id=2),
            None,
            object(),
        )
    )

    assert question.clarification == "The county borders Wales."


def test_fallback_answer_flow_ignores_model_clarification_and_omits_null(monkeypatch):
    class FakeCountyRepository:
        def __init__(self, session):
            pass

        async def get(self, county_id):
            return SimpleNamespace(name="Cornwall")

    monkeypatch.setattr(cutils, "EnglishCountyRepository", FakeCountyRepository)
    monkeypatch.setattr(
        cutils,
        "answer_question_for_entity",
        lambda *args, **kwargs: {
            "answer": True,
            "explanation": "Private fallback fact.",
            "clarification": "Cornwall is located in Devon.",
        },
    )
    question = EnglishCountyQuestionEnhanced(
        original_question="Does it border Devon?",
        question="Does it border Devon?",
        valid=True,
    )
    day = SimpleNamespace(id=1, county_id=2)

    result, _ = asyncio.run(cutils.ask_question(question, day, None, object()))
    assert result.clarification == "The county borders Devon."
    assert "Cornwall" not in result.clarification

    monkeypatch.setattr(
        cutils,
        "answer_question_for_entity",
        lambda *args, **kwargs: {
            "answer": None,
            "explanation": "Unresolved private fact.",
            "clarification": "The county borders Devon.",
        },
    )
    unresolved, _ = asyncio.run(cutils.ask_question(question, day, None, object()))
    assert unresolved.clarification is None


def test_countydle_question_repository_persists_clarification_and_player_view_redacts_explanation():
    clarification = "The county borders Wales."
    question_create = EnglishCountyQuestionCreate(
        user_id=None,
        day_id=1,
        original_question="Does it border Wales?",
        question="Does it border Wales?",
        valid=True,
        answer=True,
        explanation="The county borders Wales and has three recorded neighbors.",
        clarification=clarification,
        context="local_kb:borders_country",
    )
    session = _FakeSession()

    persisted = asyncio.run(
        CountydleQuestionRepository(session).create_question(question_create)
    )
    active_display = _player_question_display(persisted)
    completed_display = _player_question_display(persisted, terminal=True)

    assert "clarification" in CountydleQuestion.__table__.columns
    assert persisted.clarification == clarification
    assert active_display.clarification == clarification
    assert active_display.explanation == ""
    assert completed_display.explanation == question_create.explanation


def test_all_48_ceremonial_counties_exist_and_match_entities_json():
    assert SQLITE_PATH.is_file(), f"Missing {SQLITE_PATH}"
    entities = json.loads(ENTITIES_JSON.read_text(encoding="utf-8"))["entities"]
    assert len(entities) == 48

    with sqlite3.connect(SQLITE_PATH) as conn:
        rows = conn.execute(
            "SELECT id, name, county_town, region, is_coastal, is_metropolitan, population, area_km2, latitude, longitude "
            "FROM english_counties ORDER BY id"
        ).fetchall()

    assert len(rows) == 48
    db_by_id = {row[0]: row for row in rows}
    for entity in entities:
        cid = entity["id"]
        assert cid in db_by_id
        row = db_by_id[cid]
        assert row[1] == entity["name"]
        assert row[2]  # county_town
        assert row[3]  # region
        assert row[6] > 0  # population
        assert row[7] > 0  # area_km2
        assert abs(row[8] - entity["latitude"]) < 1e-6
        assert abs(row[9] - entity["longitude"]) < 1e-6


def test_county_borders_are_strictly_symmetric_and_valid():
    with sqlite3.connect(SQLITE_PATH) as conn:
        id_to_name = dict(conn.execute("SELECT id, name FROM english_counties").fetchall())
        edges = conn.execute(
            "SELECT county_id, border_county_name FROM english_county_borders_counties"
        ).fetchall()

    adjacency: dict[str, set[str]] = {name: set() for name in id_to_name.values()}
    for cid, neighbor in edges:
        county_name = id_to_name[cid]
        assert neighbor in adjacency, f"Unknown neighbor {neighbor} for {county_name}"
        assert neighbor != county_name, f"Self-border stored for {county_name}"
        adjacency[county_name].add(neighbor)

    for county_name, neighbors in adjacency.items():
        for neighbor in neighbors:
            assert county_name in adjacency[neighbor], (
                f"Asymmetric border: {county_name} -> {neighbor} missing reverse edge"
            )

    # Isle of Wight is an island county with 0 land borders
    assert adjacency["Isle of Wight"] == set()
    # Cornwall borders only Devon
    assert adjacency["Cornwall"] == {"Devon"}
    # City of London is enclaved inside Greater London
    assert adjacency["City of London"] == {"Greater London"}


@pytest.mark.parametrize(
    ("target_county", "question", "ast", "expected"),
    [
        (
            "Cornwall",
            "Is it a coastal county?",
            {
                "operator": "equals",
                "left": {"entity": "target_county", "relation": "is_coastal"},
                "right": {"value": 1},
            },
            True,
        ),
        (
            "Oxfordshire",
            "Czy to hrabstwo ma dostęp do morza?",
            {
                "operator": "equals",
                "left": {"entity": "target_county", "relation": "is_coastal"},
                "right": {"value": 1},
            },
            False,
        ),
        (
            "Northumberland",
            "Does it border Scotland?",
            {
                "operator": "contains_exact",
                "left": {"entity": "target_county", "relation": "borders_country"},
                "right": {"value": "Scotland"},
            },
            True,
        ),
        (
            "Herefordshire",
            "Czy graniczy z Walią?",
            {
                "operator": "contains_exact",
                "left": {"entity": "target_county", "relation": "borders_country"},
                "right": {"value": "Walia"},
            },
            True,
        ),
        (
            "Cornwall",
            "Does it border Devon?",
            {
                "operator": "contains_exact",
                "left": {"entity": "target_county", "relation": "borders_county"},
                "right": {"value": "Devon"},
            },
            True,
        ),
        (
            "Northumberland",
            "Does it border County Durham?",
            {
                "operator": "contains_exact",
                "left": {"entity": "target_county", "relation": "borders_county"},
                "right": {"value": "County Durham"},
            },
            True,
        ),
        (
            "Norfolk",
            "Is its county town Norwich?",
            {
                "operator": "equals",
                "left": {"entity": "target_county", "relation": "county_town"},
                "right": {"value": "Norwich"},
            },
            True,
        ),
        (
            "West Yorkshire",
            "Is it in Yorkshire?",
            {
                "operator": "contains_exact",
                "left": {"entity": "target_county", "relation": "regional_labels"},
                "right": {"value": "Yorkshire"},
            },
            True,
        ),
        (
            "Kent",
            "Czy należy do Home Counties?",
            {
                "operator": "contains_exact",
                "left": {"entity": "target_county", "relation": "regional_labels"},
                "right": {"value": "Home Counties"},
            },
            True,
        ),
        (
            "Greater Manchester",
            "Is it a metropolitan county?",
            {
                "operator": "equals",
                "left": {"entity": "target_county", "relation": "is_metropolitan"},
                "right": {"value": 1},
            },
            True,
        ),
        (
            "Cumbria",
            "Is it north of Oxfordshire?",
            {
                "operator": "north_of",
                "left": {"entity": "target_county", "relation": "latitude"},
                "right": {"entity": "Oxfordshire", "relation": "latitude"},
            },
            True,
        ),
        (
            "Norfolk",
            "Does it have access to the North Sea?",
            {
                "operator": "contains_exact",
                "left": {"entity": "target_county", "relation": "water_access"},
                "right": {"value": "North Sea"},
            },
            True,
        ),
    ],
)
def test_countydle_local_kb_questions_en_and_pl(target_county, question, ast, expected):
    plan = _make_plan(question, ast)
    result = execute_plan(LOCAL_CONFIG, target_county, plan)
    assert result is not None
    assert result.answer is expected
    assert result.explanation


@pytest.mark.parametrize(
    ("target_county", "question", "expected"),
    [
        ("Kent", "is the area south england", True),
        ("Cornwall", "is the area southern", True),
        ("Lancashire", "is the area northern", True),
        ("Lancashire", "is it northern", True),
        ("Cumbria", "is it north", True),
        ("Norfolk", "polnocna anglia", False),
        ("Cumbria", "w polnocnej angli", True),
        ("Warwickshire", "is this country located in central england", True),
        ("Oxfordshire", "does the area end in shire", True),
        ("Essex", "does the area end in shire", False),
        ("South Yorkshire", "south yorkshire", True),
        ("Essex", "essex", True),
    ],
)
def test_countydle_production_rejected_questions_compile_and_execute(target_county, question, expected):
    from local_kb_question import analyze_question

    plan = analyze_question(question, LOCAL_CONFIG, use_cache=False)
    assert plan.valid is True
    assert plan.supported is True
    result = execute_plan(LOCAL_CONFIG, target_county, plan)
    assert result is not None
    assert result.answer is expected


@pytest.mark.parametrize(
    ("target_county", "relation", "operator", "city", "expected"),
    [
        ("Tyne and Wear", "major_cities", "contains", "Newcastle", True),
        ("Tyne and Wear", "major_cities", "contains_exact", "Newcastle", True),
        ("Tyne and Wear", "major_cities", "major_cities", "Newcastle", True),
        ("Tyne and Wear", "county_town", "equals", "Newcastle", True),
        ("Cornwall", "major_cities", "contains", "Newcastle", False),
        ("East Riding of Yorkshire", "major_cities", "contains", "Hull", True),
        ("East Sussex", "major_cities", "contains", "Hove", True),
        ("Staffordshire", "major_cities", "contains", "Stoke", True),
        ("Essex", "major_cities", "contains", "Southend", True),
        ("Warwickshire", "major_cities", "contains", "Stratford", True),
        ("Warwickshire", "major_cities", "contains", "Leamington Spa", True),
        ("Hertfordshire", "major_cities", "contains", "Saint Albans", True),
        ("Hertfordshire", "major_cities", "contains", "St. Albans", True),
        ("Suffolk", "major_cities", "contains", "Bury St. Edmunds", True),
    ],
)
def test_countydle_english_city_aliases(target_county, relation, operator, city, expected):
    if operator == "major_cities":
        ast = {"operator": "major_cities", "right": {"value": city}}
    else:
        ast = {
            "operator": operator,
            "left": {"entity": "target_county", "relation": relation},
            "right": {"value": city},
        }
    plan = _make_plan(f"Is it home to {city}?", ast)
    result = execute_plan(LOCAL_CONFIG, target_county, plan)
    assert result is not None
    assert result.answer is expected


def test_countydle_city_alias_map_highlight_includes_tyne_and_wear():
    ast = {
        "operator": "contains",
        "left": {"entity": "target_county", "relation": "major_cities"},
        "right": {"value": "Newcastle"},
    }
    plan = _make_plan("Is it home to Newcastle?", ast)
    result = execute_plan(LOCAL_CONFIG, "Tyne and Wear", plan)
    assert result is not None
    assert result.answer is True
    assert result.map_highlight is not None
    assert "Tyne and Wear" in result.map_highlight["matched"]
