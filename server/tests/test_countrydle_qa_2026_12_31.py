"""Regression tests for Countrydle 2026-12-31 audit mistakes (Tanzania)."""

import pytest

from countrydle import local_planner
from countrydle.local_answering import execute_local_plan
from countrydle.local_planner import QuestionPlan, analyze_question_for_local_plan
from countrydle.template_compiler import compile_template_plan
from countrydle.utils import question_enhanced_from_plan
from planner_protocol import PLANNER_OPERATORS, compile_planner_response


def _compile_and_eval(question: str, country: str):
    compiled = compile_template_plan(question, english_only=False)
    assert compiled is not None, f"Expected template match for {question!r}"
    nodes, improved = compiled
    ast = compile_planner_response(
        {"route": "local", "plan": nodes},
        relations=set(local_planner.SUPPORTED_RELATIONS),
        operators=PLANNER_OPERATORS | {"any", "all"},
        target_entity="target_country",
        allow_named_entities=True,
    )
    ans = execute_local_plan(ast, country, improved)
    assert ans is not None, f"Expected local answer for {question!r} on {country!r}"
    return ast, ans


def test_fully_surrounded_by_water_with_trailing_slash():
    _, tanzania = _compile_and_eval("fully surrounded by water/", "Tanzania")
    assert tanzania.answer is False
    assert tanzania.relation == "is_island"

    _, japan = _compile_and_eval("fully surrounded by water/", "Japan")
    assert japan.answer is True


@pytest.mark.parametrize(
    "question",
    [
        "sea/ocean access?",
        "west/east coast?",
        "surrounded by South Africa",
        "is it surrounded by France?",
        "speak english?",
        "language english?",
        "is arabic main language",
        "is more than 50% muslim",
        "is islam the state religion",
    ],
)
def test_ambiguous_or_unsupported_questions_fall_through_template(question):
    assert compile_template_plan(question, english_only=False) is None


def test_majority_and_dominant_religion_templates():
    _, tz_muslim = _compile_and_eval("are muslims majority", "Tanzania")
    assert tz_muslim.answer is False
    assert tz_muslim.relation == "dominant_religion"

    _, ma_muslim = _compile_and_eval("are muslims majority", "Morocco")
    assert ma_muslim.answer is True

    ast_chris, tz_chris = _compile_and_eval("are christians majority", "Tanzania")
    assert ast_chris["operator"] == "or"
    assert {c["right"]["value"] for c in ast_chris["conditions"]} == {
        "Catholic",
        "Orthodox",
        "Protestant",
        "Christianity",
    }
    assert tz_chris.answer is True

    _, us_chris = _compile_and_eval("are christians majority", "United States")
    assert us_chris.answer is True

    _, ma_chris = _compile_and_eval("are christians majority", "Morocco")
    assert ma_chris.answer is False


def test_spoken_language_templates():
    _, tz_swahili = _compile_and_eval("is swahili spoken", "Tanzania")
    assert tz_swahili.answer is True
    assert tz_swahili.relation == "official_language"

    _, tz_arabic = _compile_and_eval("do people speak arabic", "Tanzania")
    assert tz_arabic.answer is False

    _, eg_arabic = _compile_and_eval("do people speak arabic", "Egypt")
    assert eg_arabic.answer is True


def test_planner_blocks_ungrounded_any_country_placeholder(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "offline-test-key")
    monkeypatch.setattr(
        "utils.ai_clients.generate_gemini_json",
        lambda *args, **kwargs: {
            "route": "local",
            "plan": [
                {
                    "operator": "equals",
                    "left": {"entity": "target_country", "relation": "name"},
                    "right": {"value": "any_country"},
                }
            ],
        },
    )
    plan = analyze_question_for_local_plan("weirdly phrased boundary test?", use_cache=False)
    assert plan.valid is True
    assert plan.supported is False
    assert plan.explanation is None
    assert "any_country" not in (plan.explanation or "")


def test_planner_keeps_clarify_for_grounded_unknown_country(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "offline-test-key")
    monkeypatch.setattr(
        "utils.ai_clients.generate_gemini_json",
        lambda *args, **kwargs: {
            "route": "local",
            "plan": [
                {
                    "operator": "equals",
                    "left": {"entity": "target_country", "relation": "name"},
                    "right": {"value": "Narnia"},
                }
            ],
        },
    )
    plan = analyze_question_for_local_plan("Does it border Narnia?", use_cache=False)
    assert plan.valid is False
    assert plan.supported is False
    assert plan.explanation == "Please clarify which country you mean by 'Narnia'."


def test_fallback_rewrite_guard_prevents_official_language_distortion():
    bad_plan = QuestionPlan(
        original_question="is arabic main language",
        valid=True,
        supported=False,
        improved_question="Does Arabic serve as an official language?",
        explanation=None,
        plan=None,
    )
    enhanced = question_enhanced_from_plan("is arabic main language", bad_plan)
    assert enhanced.question == "is arabic main language"

    legit_plan = QuestionPlan(
        original_question="is arabic an official language here?",
        valid=True,
        supported=False,
        improved_question="Does the country have Arabic as an official language?",
        explanation=None,
        plan=None,
    )
    enhanced_legit = question_enhanced_from_plan("is arabic an official language here?", legit_plan)
    assert enhanced_legit.question == "Does the country have Arabic as an official language?"


def test_flag_color_spoiler_clarification_restates_cleanly():
    from countrydle.utils import _is_leaky_clarification, _select_clarification
    from schemas.countrydle import QuestionEnhanced

    q_flag = QuestionEnhanced(
        original_question="is the flag of this country mainly red?",
        question="Is the flag of this country mainly red?",
        valid=True,
        explanation=None,
    )
    assert _is_leaky_clarification("The flag is mainly light blue.", {"Tuvalu"}, q_flag) is True
    clar = _select_clarification("No, the flag is mainly light blue.", {"Tuvalu"}, q_flag, False)
    assert clar == "The flag of this country is not mainly red."
    assert "blue" not in clar.lower()


def test_continent_typo_clarification_suggests_continent(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "offline-test-key")
    monkeypatch.setattr(
        "utils.ai_clients.generate_gemini_json",
        lambda *args, **kwargs: {
            "route": "local",
            "plan": [
                {
                    "operator": "equals",
                    "left": {"entity": "target_country", "relation": "name"},
                    "right": {"value": "eyrope"},
                }
            ],
        },
    )
    plan = analyze_question_for_local_plan("eyrope", use_cache=False)
    assert plan.valid is False
    assert plan.supported is False
    assert "did you mean Europe?" in (plan.explanation or "")


def test_explanation_sanitizer_strips_context_states_that():
    from utils.explanation_sanitizer import sanitize_explanation_for_player

    assert (
        sanitize_explanation_for_player("The context states that Swahili is the national language.")
        == "Swahili is the national language."
    )
    assert (
        sanitize_explanation_for_player("According to the context, it sits in Europe.")
        == "It sits in Europe."
    )


def test_language_family_belong_to_group_template():
    _, sk = _compile_and_eval("does its language belong to the Slavic group?", "Slovakia")
    assert sk.answer is True
    assert sk.relation == "official_language"

    _, tz = _compile_and_eval("does its language belong to the Slavic group?", "Tanzania")
    assert tz.answer is False
