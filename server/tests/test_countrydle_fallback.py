import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from starlette.requests import Request
from starlette.responses import Response

from countrydle import _do_ask_question, utils
from countrydle.local_planner import QuestionPlan
from schemas.countrydle import QuestionBase, QuestionCreate, QuestionEnhanced


@pytest.fixture
def enhanced_question():
    return QuestionEnhanced(
        original_question="Was the Central African Republic part of the Axis powers during World War II?",
        question="Was the Central African Republic part of the Axis powers during World War II?",
        valid=True,
        explanation="A yes/no historical question.",
        intent="Check Axis membership during World War II.",
        required_info="The country's Axis membership during World War II.",
    )


@pytest.mark.parametrize("answer", [True, False, None])
def test_fallback_accepts_boolean_answers_and_explicit_abstention(monkeypatch, enhanced_question, answer):
    monkeypatch.setattr("utils.fallback_answers.gemini_json", lambda *args, **kwargs: {
        "answer": answer,
        "explanation": "Historical records establish the requested fact." if answer is not None else "The available evidence is insufficient to determine this fact.",
    })
    result = utils.answer_question_for_entity(enhanced_question, "Central African Republic", "")
    assert result["answer"] is answer


@pytest.mark.parametrize("response", [
    {"explanation": "The provider omitted the answer."},
    {"answer": "false", "explanation": "The provider returned text instead of a boolean."},
    {"answer": 0, "explanation": "The provider returned a number instead of a boolean."},
    {"answer": [], "explanation": "The provider returned an invalid answer type."},
    [],
    {"answer": False, "explanation": None},
    {"answer": False, "explanation": "Known answer.", "debug": "unexpected provider field"},
])
def test_fallback_rejects_malformed_provider_answers(monkeypatch, enhanced_question, response):
    monkeypatch.setattr("utils.fallback_answers.gemini_json", lambda *args, **kwargs: response)

    with pytest.raises(ValueError):
        utils.answer_question_for_entity(enhanced_question, "Central African Republic", "")


@pytest.mark.anyio
async def test_provider_schema_failure_is_unavailable_not_an_invalid_question(monkeypatch, async_client):
    day = SimpleNamespace(id=7, country_id=31)
    monkeypatch.setattr("countrydle.CountrydleRepository.get_today_country", AsyncMock(return_value=day))
    monkeypatch.setattr("countrydle.gutils.analyze_and_answer_locally",
                        AsyncMock(side_effect=ValueError("Provider omitted the answer")))
    response = await async_client.post("/countrydle/question", json={"question": "Is it in Europe?"})
    assert response.status_code == 503
    assert "valid" not in response.json()

@pytest.mark.anyio
async def test_valid_abstention_does_not_record_or_consume_daily_question(monkeypatch):
    day = SimpleNamespace(id=7, country_id=31)
    question = QuestionCreate(
        user_id=10,
        day_id=7,
        original_question="Is the country's population above 20 million?",
        question="Is the country's population above 20 million?",
        valid=True,
        answer=None,
        explanation="The available evidence is insufficient to determine the population threshold.",
        intent="Compare population with a threshold.",
        required_info="Population",
        context=None,
    )
    monkeypatch.setattr("countrydle.CountrydleRepository.get_today_country", AsyncMock(return_value=day))
    monkeypatch.setattr("countrydle.check_question_available", AsyncMock())
    monkeypatch.setattr("countrydle.gutils.analyze_and_answer_locally", AsyncMock(return_value=(question, None)))
    persist = AsyncMock()
    monkeypatch.setattr("countrydle.CountrydleQuestionsRepository.create_question", persist)
    consume = AsyncMock()
    monkeypatch.setattr("countrydle.consume_question", consume)
    request = Request({
        "type": "http", "method": "POST", "path": "/countrydle/question",
        "headers": [], "query_string": b"", "scheme": "http",
        "server": ("test", 80), "client": ("test", 80),
    })

    with pytest.raises(HTTPException) as error:
        await _do_ask_question(
            QuestionBase(question="Is the country's population above 20 million?"),
            SimpleNamespace(id=10), AsyncMock(), request, Response(),
        )

    assert error.value.status_code == 503
    assert persist.await_count == 0
    assert consume.await_count == 0


@pytest.mark.anyio
async def test_invalid_question_stays_in_existing_rejection_flow(monkeypatch):
    invalid_plan = QuestionPlan(
        original_question="Tell me about the country.", valid=False, supported=False,
        improved_question=None, explanation="This is not a yes/no question.", plan=None,
    )

    class CountryRepository:
        def __init__(self, session):
            pass

        async def get(self, country_id):
            return SimpleNamespace(name="Poland")

    monkeypatch.setattr(utils, "CountryRepository", CountryRepository)
    monkeypatch.setattr(utils, "analyze_question_for_local_plan", lambda *args, **kwargs: invalid_plan)

    question, plan = await utils.analyze_and_answer_locally(
        "Tell me about the country.", SimpleNamespace(id=4, country_id=31), None, AsyncMock(),
    )

    assert question.valid is False
    assert question.answer is None



@pytest.mark.parametrize("leaky_clarification", [
    "Algeria is located to the west of the border it shares with Libya.",
    "The country is located to the west of the border it shares with Libya.",
    "The country is bordered to the east by Libya, placing it west of the border.",
])
def test_reported_shared_border_clarification_does_not_leak_target_identity(monkeypatch, leaky_clarification):
    question = QuestionEnhanced(
        original_question="is it west from libya - algieria border",
        question="Is the country west of the border between Libya and Algeria?",
        valid=True,
        explanation="Check relative position to the Libya-Algeria border.",
        intent="Check relative position to the Libya-Algeria border.",
        required_info="Position relative to the border between Libya and Algeria.",
    )
    monkeypatch.setattr("utils.fallback_answers.gemini_json", lambda *args, **kwargs: {
        "answer": True,
        "explanation": "Algeria is bordered to the east by Libya, which places it to the west of the shared border.",
        "clarification": leaky_clarification,
    })
    result = utils.answer_question_for_entity(question, "Algeria", "")
    assert result["answer"] is True
    assert result["clarification"] == "The country is west of the border between Libya and Algeria."
    assert "shares" not in result["clarification"].casefold()
    assert "bordered" not in result["clarification"].casefold()


def test_reported_slash_sea_or_ocean_question_compiles_to_water_access():
    from countrydle.local_answering import try_answer_locally
    from countrydle.template_compiler import compile_template_plan

    compiled = compile_template_plan("czy ma dostep do morza/oceanu?")
    assert compiled is not None
    ast, _ = compiled
    assert ast == [{"operator": "exists", "left": {"entity": "target_country", "relation": "water_access"}}]

    res = try_answer_locally("czy ma dostep do morza/oceanu?", "Tunisia")
    assert res is not None
    assert res.answer is True
    assert res.relation == "water_access"

@pytest.mark.skipif(
    os.getenv("COUNTRYDLE_RUN_LIVE_FALLBACK_EVAL") != "1",
    reason="Explicit live fallback opt-in required",
)
@pytest.mark.anyio
@pytest.mark.parametrize("question_text, expected", [
    ("Was France an EU member in 2010?", False),
    ("Does France have more inhabitants than Germany?", True),
    ("Is the population of France greater than the population of Germany?", False),
])
async def test_live_fallback_binds_named_subject_but_keeps_named_references(
    monkeypatch, question_text, expected,
):
    from utils import fallback

    monkeypatch.setattr(utils.CountryRepository, "get", AsyncMock(return_value=SimpleNamespace(
        name="Pakistan", official_name="Islamic Republic of Pakistan",
    )))
    context = (
        "Pakistan has never been an EU member. France is a founding EU member. "
        "Pakistan population: 241499431; Germany population: 83491249; "
        "France population: 66351959."
    )

    async def retrieve(*args, **kwargs):
        return [SimpleNamespace(text=context)], []

    monkeypatch.setattr(fallback, "get_fragments_matching_question", retrieve)
    question = QuestionEnhanced(
        original_question=question_text, question=question_text, valid=True,
        explanation=None, intent="Membership/population comparison",
        required_info="EU membership and population",
    )
    # Only metadata/retrieval are controlled; the actual fallback model supplies the answer.
    response, _ = await utils.ask_question(
        question, SimpleNamespace(country_id=1, id=1), None, AsyncMock(), use_cache=False,
    )
    assert response.answer is expected
    assert "pakistan" not in response.explanation.casefold()


def test_entirely_in_hemisphere_clarification_does_not_drop_qualifier():
    from countrydle.answering.clarifications import generate_plan_clarification

    plan = {
        "operator": "and",
        "conditions": [
            {
                "operator": "contains",
                "left": {"entity": "target_country", "relation": "hemisphere"},
                "right": {"value": "Northern"},
            },
            {
                "operator": "not",
                "condition": {
                    "operator": "contains",
                    "left": {"entity": "target_country", "relation": "hemisphere"},
                    "right": {"value": "Southern"},
                },
            },
        ],
    }
    assert (
        generate_plan_clarification(plan, False)
        == "The country is not entirely in the Northern Hemisphere."
    )
    assert (
        generate_plan_clarification(plan, True)
        == "The country is entirely in the Northern Hemisphere."
    )


def test_fallback_clarification_skips_full_clauses_starting_with_in():
    from countrydle.utils import _build_fallback_clarification
    from schemas.countrydle import QuestionEnhanced

    full_clause = QuestionEnhanced(
        original_question="In this country were elections in 2026",
        question="In this country were elections in 2026",
        valid=True,
        explanation="",
    )
    assert _build_fallback_clarification(full_clause, False) is None

    short_phrase = QuestionEnhanced(
        original_question="in South America",
        question="in South America",
        valid=True,
        explanation="",
    )
    assert _build_fallback_clarification(short_phrase, False) == "The country is not in South America."


def test_us_state_borders_country_exists_clarification():
    from local_kb.clarification import build_clarification
    from local_kb_question import QuestionPlan
    from us_statedle.utils import LOCAL_CONFIG

    plan = QuestionPlan(
        original_question="Does it border another country?",
        valid=True,
        supported=True,
        improved_question="Does the US state border another country?",
        explanation="",
        plan={
            "operator": "exists",
            "left": {"entity": "target_state", "relation": "borders_country"},
        },
    )
    assert build_clarification(LOCAL_CONFIG, plan, False) == "The US state does not border another country."
    assert build_clarification(LOCAL_CONFIG, plan, True) == "The US state borders another country."


def test_backend_language_notice_detection():
    from utils.language_detect import build_language_notice

    assert build_language_notice("Czy kraj leży w Europie?") is not None
    assert build_language_notice("czy lezy w afryce") is not None
    assert build_language_notice("azja") is not None
    assert build_language_notice("Est-ce que ce pays est en Europe?") is not None
    assert build_language_notice("Is it in Europe?") is None
    assert build_language_notice("Is it Côte d'Ivoire?") is None
    assert build_language_notice("is it in euroassia") is None


def test_non_contiguous_starts_with_letters_do_not_render_as_range():
    from countrydle.answering.clarifications import generate_plan_clarification

    non_contiguous = {
        "operator": "or",
        "conditions": [
            {"operator": "starts_with", "left": {"entity": "target_country", "relation": "name"}, "right": {"value": "t"}},
            {"operator": "starts_with", "left": {"entity": "target_country", "relation": "name"}, "right": {"value": "s"}},
            {"operator": "starts_with", "left": {"entity": "target_country", "relation": "name"}, "right": {"value": "m"}},
        ],
    }
    assert (
        generate_plan_clarification(non_contiguous, False)
        == "The country name does not start with T, S, or M."
    )

    contiguous = {
        "operator": "or",
        "conditions": [
            {"operator": "starts_with", "left": {"entity": "target_country", "relation": "name"}, "right": {"value": "a"}},
            {"operator": "starts_with", "left": {"entity": "target_country", "relation": "name"}, "right": {"value": "b"}},
            {"operator": "starts_with", "left": {"entity": "target_country", "relation": "name"}, "right": {"value": "c"}},
        ],
    }
    assert (
        generate_plan_clarification(contiguous, False)
        == "The country name does not start with a letter from A to C."
    )


def test_borders_country_exists_clarification_says_any_other_country():
    from countrydle.answering.clarifications import generate_plan_clarification

    plan = {
        "operator": "exists",
        "left": {"entity": "target_country", "relation": "borders_country"},
    }
    assert generate_plan_clarification(plan, False) == "The country does not border any other country."
    assert generate_plan_clarification(plan, True) == "The country borders another country."


def test_fallback_clarification_avoids_garbled_noun_splits_and_polarity_contradictions():
    from countrydle.utils import _build_fallback_clarification, _select_clarification
    from schemas.countrydle import QuestionEnhanced

    for q_text in (
        "Is English commonly spoken in this country?",
        "Is the population of the country black?",
        "Are the main people of this country Caucasian?",
        "Is the country's area smaller than the area of the Samoan Islands?",
    ):
        q = QuestionEnhanced(original_question=q_text, question=q_text, valid=True, explanation="")
        assert _build_fallback_clarification(q, False) is None

    # Polarity guard: positive LLM clarification on a False answer must be dropped
    q_pol = QuestionEnhanced(
        original_question="Czy mówi się tam w języku pokrewnym do hiszpańskiego?",
        question="Is the official language spoken in the country related to Spanish?",
        valid=True,
        explanation="",
    )
    assert (
        _select_clarification(
            "Official language spoken in the country is related to Spanish.",
            {"Palau"},
            q_pol,
            False,
        )
        is None
    )
    assert (
        _select_clarification(
            "The official language spoken in the country is not related to Spanish.",
            {"Palau"},
            q_pol,
            False,
        )
        == "The official language spoken in the country is not related to Spanish."
    )



