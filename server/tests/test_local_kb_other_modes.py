import pathlib
from dataclasses import replace

import pytest

from local_kb_question import LocalModeConfig, QuestionPlan, execute_plan
from powiatdle.utils import LOCAL_CONFIG as POWIAT_RUNTIME_CONFIG
from us_statedle.utils import LOCAL_CONFIG as US_STATE_RUNTIME_CONFIG
from wojewodztwodle.utils import LOCAL_CONFIG as VOIVODESHIP_RUNTIME_CONFIG


_TEST_DIR = pathlib.Path(__file__).resolve().parent
DATA_DIR = _TEST_DIR.parent / "data" if (_TEST_DIR.parent / "data").exists() else _TEST_DIR.parents[1] / "data"
REQUIRED_DBS = [
    DATA_DIR / "us_state_facts.sqlite",
    DATA_DIR / "powiat_facts.sqlite",
    DATA_DIR / "voivodeship_facts.sqlite",
]

US_STATE_CONFIG = replace(US_STATE_RUNTIME_CONFIG, db_path=DATA_DIR / "us_state_facts.sqlite")
POWIAT_CONFIG = replace(POWIAT_RUNTIME_CONFIG, db_path=DATA_DIR / "powiat_facts.sqlite")
VOIVODESHIP_CONFIG = replace(VOIVODESHIP_RUNTIME_CONFIG, db_path=DATA_DIR / "voivodeship_facts.sqlite")


pytestmark = pytest.mark.skipif(
    not all(path.exists() for path in REQUIRED_DBS),
    reason="Local SQLite KB files for US states, powiats, and voivodeships are missing",
)


def question_plan(plan: dict) -> QuestionPlan:
    return QuestionPlan(
        original_question="Test question?",
        valid=True,
        supported=True,
        improved_question="Test question?",
        explanation="Test planner explanation.",
        plan=plan,
    )


def answer(config: LocalModeConfig, entity_name: str, plan: dict):
    return execute_plan(config, entity_name, question_plan(plan))


def left(config: LocalModeConfig, relation: str) -> dict:
    return {"entity": config.target_entity, "relation": relation}


def contains(config: LocalModeConfig, relation: str, value: str) -> dict:
    return {"operator": "contains", "left": left(config, relation), "value": value}


def contains_partial(config: LocalModeConfig, relation: str, value: str) -> dict:
    return {"operator": "contains_partial", "left": left(config, relation), "value": value}


def equals(config: LocalModeConfig, relation: str, value) -> dict:
    return {"operator": "equals", "left": left(config, relation), "right": {"value": value}}


def scalar(config: LocalModeConfig, operator: str, relation: str, value) -> dict:
    return {"operator": operator, "left": left(config, relation), "right": value}


def test_regional_category_explanations_use_english_display_values():
    macroregion = answer(VOIVODESHIP_CONFIG, "Małopolskie", equals(VOIVODESHIP_CONFIG, "macroregion", "południe"))
    assert macroregion.answer is True
    assert "south" in macroregion.explanation.lower()
    assert "południe" not in macroregion.explanation.lower()

    direction = answer(VOIVODESHIP_CONFIG, "Małopolskie", contains(VOIVODESHIP_CONFIG, "regional_labels", "południowa Polska"))
    assert direction.answer is True
    assert "southern Poland" in direction.explanation
    assert "południowa Polska" not in direction.explanation
    assert "Małopolska" in direction.explanation


def test_water_explanation_lists_recorded_bodies_not_hierarchy_aliases():
    result = answer(VOIVODESHIP_CONFIG, "Pomorskie", {"operator": "exists", "left": left(VOIVODESHIP_CONFIG, "water_access")})
    assert result.answer is True
    assert "Baltic Sea" in result.explanation
    assert "(1)" in result.explanation
    assert result.explanation.count("Baltic Sea") == 1


def test_inclusive_numeric_comparisons_keep_equality_and_direction():
    for operator, excluded_year in (("less_than_or_equal", 1791), ("greater_than_or_equal", 1793)):
        result = answer(US_STATE_CONFIG, "Kentucky", scalar(US_STATE_CONFIG, operator, "admission_year", 1792))
        assert result is not None
        assert result.answer is True
        assert answer(US_STATE_CONFIG, "Kentucky", scalar(US_STATE_CONFIG, operator, "admission_year", excluded_year)).answer is False


def test_hyphen_predicate_distinguishes_names_and_dashes():
    plan = {"operator": "has_hyphen", "left": left(VOIVODESHIP_CONFIG, "name")}
    result = answer(VOIVODESHIP_CONFIG, "Kujawsko-Pomorskie", plan)
    assert result is not None
    assert result.answer is True
    assert answer(VOIVODESHIP_CONFIG, "Pomorskie", plan).answer is False
    assert answer(VOIVODESHIP_CONFIG, "Pomorskie", {"operator": "has_hyphen", "left": {"value": "North–South"}}).answer is False


@pytest.mark.parametrize(
    ("state", "relation", "value"),
    [
        ("California", "region", "West"),
        ("California", "division", "Pacific"),
        ("California", "water_access", "Pacific Ocean"),
        ("California", "regional_labels", "West Coast"),
        ("California", "borders_state", "Oregon"),
        ("New York", "regional_labels", "East Coast"),
        ("New York", "water_access", "Lake Ontario"),
        ("Texas", "regional_labels", "Gulf Coast"),
        ("Texas", "borders_country", "Mexico"),
        ("Colorado", "mountain_ranges", "Rocky Mountains"),
        ("Florida", "major_highways", "I-95"),
    ],
)
def test_us_state_list_and_scalar_relations(state, relation, value):
    result = answer(US_STATE_CONFIG, state, contains(US_STATE_CONFIG, relation, value))

    assert result is not None
    assert result.answer is True
    assert relation in result.relations


def test_us_state_numeric_text_and_derived_coast_checks():
    assert answer(US_STATE_CONFIG, "California", scalar(US_STATE_CONFIG, "greater_than", "population", 30_000_000)).answer is True
    assert answer(US_STATE_CONFIG, "California", scalar(US_STATE_CONFIG, "less_than", "admission_year", 1900)).answer is True
    assert answer(US_STATE_CONFIG, "California", scalar(US_STATE_CONFIG, "contains_text", "nickname", "Golden")).answer is True
    assert answer(US_STATE_CONFIG, "California", equals(US_STATE_CONFIG, "civil_war_side", "Union")).answer is True
    assert answer(US_STATE_CONFIG, "California", contains(US_STATE_CONFIG, "region", "West Coast")).answer is True
    assert answer(US_STATE_CONFIG, "New York", contains(US_STATE_CONFIG, "region", "East Coast")).answer is True
    assert answer(US_STATE_CONFIG, "Michigan", contains(US_STATE_CONFIG, "water_access", "Great Lakes")).answer is True
    assert answer(US_STATE_CONFIG, "California", contains(US_STATE_CONFIG, "region", "East Coast")).answer is False


def test_longitude_greater_than_uses_ast_not_question_direction():
    plan = replace(
        question_plan(scalar(US_STATE_CONFIG, "greater_than", "longitude", -74)),
        original_question="Is it further west than 74 degrees west?",
        improved_question="Is it further west than 74 degrees west?",
    )

    result = execute_plan(US_STATE_CONFIG, "California", plan)

    assert result is not None
    assert result.answer is False


def test_coordinate_wrapped_literal_evaluates_numeric_comparison():
    result = answer(
        US_STATE_CONFIG,
        "California",
        scalar(US_STATE_CONFIG, "less_than", "longitude", {"value": -74}),
    )

    assert result is not None
    assert result.answer is True


@pytest.mark.parametrize(
    ("operator", "relation", "threshold", "expected"),
    [
        ("east_of", "longitude", -74, False),
        ("south_of", "latitude", 0, False),
        ("west_of", "longitude", 0, True),
        ("north_of", "latitude", {"value": 0}, True),
    ],
)
def test_coordinate_directions_and_zero_thresholds(
    operator, relation, threshold, expected
):
    node = scalar(US_STATE_CONFIG, operator, relation, threshold)
    # An explicit right operand takes precedence, including when it is zero.
    node["value"] = 1000

    result = answer(US_STATE_CONFIG, "California", node)

    assert result is not None
    assert result.answer is expected


@pytest.mark.parametrize(
    ("operator", "relation", "expected"),
    [
        ("east_of", "longitude", False),
        ("south_of", "latitude", False),
        ("equals", "longitude", True),
    ],
)
def test_coordinate_entity_reference_equality_boundary(
    operator, relation, expected
):
    result = answer(
        US_STATE_CONFIG,
        "California",
        scalar(US_STATE_CONFIG, operator, relation, left(US_STATE_CONFIG, relation)),
    )

    assert result is not None
    assert result.answer is expected


@pytest.mark.parametrize(
    "threshold",
    [
        {"entity": US_STATE_CONFIG.target_entity, "relation": "made_up_coordinate"},
        {"value": None},
        {"value": "unknown"},
    ],
)
def test_coordinate_unknown_threshold_does_not_produce_local_answer(threshold):
    result = answer(
        US_STATE_CONFIG,
        "California",
        scalar(US_STATE_CONFIG, "east_of", "longitude", threshold),
    )

    assert result is None


def test_border_operator_resolves_entity_reference_and_explains_name():
    result = answer(
        US_STATE_CONFIG,
        "California",
        {"operator": "borders_state", "right": left(US_STATE_CONFIG, "name")},
    )

    assert result is not None
    assert result.answer is False
    assert "does not border California" in result.explanation
    assert "target_state" not in result.explanation


@pytest.mark.parametrize(
    ("powiat", "relation", "value"),
    [
        ("Kraków", "voivodeship", "małopolskie"),
        ("Kraków", "registration_plates", "KR"),
        ("Kraków", "major_rivers", "Wisła"),
        ("Kraków", "major_roads", "A4"),
        ("Powiat krakowski", "seat", "Kraków"),
        ("Powiat krakowski", "borders_powiat", "Kraków"),
        ("Powiat krakowski", "registration_plates", "KRK"),
        ("Powiat tatrzański", "seat", "Zakopane"),
        ("Powiat tatrzański", "registration_plates", "KTT"),
        ("Powiat tatrzański", "major_rivers", "Dunajec"),
    ],
)
def test_powiat_local_relations(powiat, relation, value):
    result = answer(POWIAT_CONFIG, powiat, contains(POWIAT_CONFIG, relation, value))

    assert result is not None
    assert result.answer is True
    assert relation in result.relations


def test_powiat_numeric_boolean_and_negative_cases():
    assert answer(POWIAT_CONFIG, "Kraków", equals(POWIAT_CONFIG, "is_city_county", 1)).answer is True
    assert answer(POWIAT_CONFIG, "Powiat krakowski", equals(POWIAT_CONFIG, "is_city_county", 0)).answer is True
    assert answer(POWIAT_CONFIG, "Powiat krakowski", scalar(POWIAT_CONFIG, "greater_than", "gmina_count", 10)).answer is True
    assert answer(POWIAT_CONFIG, "Powiat tatrzański", scalar(POWIAT_CONFIG, "less_than", "population", 100_000)).answer is True
    assert answer(POWIAT_CONFIG, "Powiat tatrzański", contains(POWIAT_CONFIG, "borders_powiat", "Kraków")).answer is False


@pytest.mark.parametrize("question", [
    "czy jest to miasto na prawach powiatu?",
    "is it a city county?",
])
@pytest.mark.parametrize(("county", "expected"), [
    ("Kraków", True), ("Powiat krakowski", False),
])
def test_city_county_questions_in_both_languages_have_english_factual_output(
    question, county, expected, monkeypatch
):
    import local_kb_question

    def unexpected_provider(*args, **kwargs):
        pytest.fail("City-county questions must be answered locally")

    monkeypatch.setattr(local_kb_question, "gemini_json", unexpected_provider)
    plan = local_kb_question.analyze_question(question, POWIAT_CONFIG, use_cache=False)
    result = execute_plan(POWIAT_CONFIG, county, plan)
    assert plan.original_question == question
    assert "city county" in plan.improved_question.lower()
    assert result is not None
    assert result.answer is expected
    assert "is_city_county" in result.relations
    assert result.explanation.startswith("Yes" if expected else "No")
    assert ("city with county rights" if expected else "land county") in result.explanation


@pytest.mark.parametrize("question", [
    "czy to województwo graniczy z Niemcami?",
    "does it border Germany?",
])
@pytest.mark.parametrize(("voivodeship", "expected"), [
    ("Dolnośląskie", True), ("Małopolskie", False),
])
def test_border_questions_in_both_languages_have_english_factual_output(
    question, voivodeship, expected, monkeypatch
):
    import local_kb_question

    def unexpected_provider(*args, **kwargs):
        pytest.fail("Border questions must be answered locally")

    monkeypatch.setattr(local_kb_question, "gemini_json", unexpected_provider)
    plan = local_kb_question.analyze_question(question, VOIVODESHIP_CONFIG, use_cache=False)
    result = execute_plan(VOIVODESHIP_CONFIG, voivodeship, plan)
    assert plan.original_question == question
    assert "Germany" in plan.improved_question
    assert result is not None
    assert result.answer is expected
    assert "borders_country" in result.relations
    assert result.explanation.startswith("Yes" if expected else "No")
    assert "neighboring countries" in result.explanation
    assert "Germany" in result.explanation


@pytest.mark.parametrize(
    ("voivodeship", "relation", "value"),
    [
        ("Małopolskie", "seat", "Kraków"),
        ("Małopolskie", "macroregion", "południe"),
        ("Małopolskie", "borders_country", "Słowacja"),
        ("Małopolskie", "borders_voivodeship", "Śląskie"),
        ("Małopolskie", "mountain_ranges", "Tatry"),
        ("Małopolskie", "historical_region", "Małopolska"),
        ("Pomorskie", "water_access", "Morze Bałtyckie"),
        ("Pomorskie", "regional_labels", "nadmorska Polska"),
        ("Podlaskie", "borders_country", "Litwa"),
        ("Śląskie", "historical_region", "Górny Śląsk"),
    ],
)
def test_voivodeship_local_relations(voivodeship, relation, value):
    result = answer(VOIVODESHIP_CONFIG, voivodeship, contains(VOIVODESHIP_CONFIG, relation, value))

    assert result is not None
    assert result.answer is True
    assert relation in result.relations


def test_voivodeship_numeric_boolean_and_negative_cases():
    assert answer(VOIVODESHIP_CONFIG, "Pomorskie", equals(VOIVODESHIP_CONFIG, "is_coastal", 1)).answer is True
    assert answer(VOIVODESHIP_CONFIG, "Małopolskie", equals(VOIVODESHIP_CONFIG, "is_coastal", 0)).answer is True
    assert answer(VOIVODESHIP_CONFIG, "Mazowieckie", scalar(VOIVODESHIP_CONFIG, "greater_than", "population", 5_000_000)).answer is True
    assert answer(VOIVODESHIP_CONFIG, "Opolskie", scalar(VOIVODESHIP_CONFIG, "less_than", "area", 10_000)).answer is True
    assert answer(VOIVODESHIP_CONFIG, "Pomorskie", contains(VOIVODESHIP_CONFIG, "borders_country", "Słowacja")).answer is False



def test_voivodeship_mountain_ranges():
    exist_plan = question_plan({"operator": "exists", "left": {"entity": "target_voivodeship", "relation": "mountain_ranges"}})
    ans_malopolskie = execute_plan(VOIVODESHIP_CONFIG, "Małopolskie", exist_plan)
    assert ans_malopolskie is not None
    assert ans_malopolskie.answer is True
    assert "Beskidy" in ans_malopolskie.explanation
    assert "Tatry" in ans_malopolskie.explanation

    ans_mazowieckie = execute_plan(VOIVODESHIP_CONFIG, "Mazowieckie", exist_plan)
    assert ans_mazowieckie is not None
    assert ans_mazowieckie.answer is False
    assert "mountain ranges" in ans_mazowieckie.explanation
    assert "none" in ans_mazowieckie.explanation

def test_voivodeship_lodzkie_does_not_border_pomorskie_question():
    plan = question_plan(contains(VOIVODESHIP_CONFIG, "borders_voivodeship", "Pomorskie"))
    plan = QuestionPlan(
        original_question="Czy graniczy z woj. pomorskim?",
        valid=plan.valid,
        supported=plan.supported,
        improved_question="Czy województwo graniczy z województwem pomorskim?",
        explanation="Użytkownik chce sprawdzić, czy docelowe województwo sąsiaduje z województwem pomorskim.",
        plan=plan.plan,
    )

    result = execute_plan(VOIVODESHIP_CONFIG, "Łódzkie", plan)

    assert result is not None
    assert result.answer is False
    assert "borders_voivodeship" in result.relations


def test_slaskie_borders_lodzkie_with_city_and_inflected_names():
    for name in ("Łódzkie", "Łódź", "lodzkie", "łódzkim", "województwo łódzkie"):
        plan = question_plan(contains(VOIVODESHIP_CONFIG, "borders_voivodeship", name))
        ans = execute_plan(VOIVODESHIP_CONFIG, "Śląskie", plan)
        assert ans is not None
        assert ans.answer is True, f"Failed for {name}: {ans.explanation}"
        assert "Łódzkie" in ans.explanation
        assert "neighboring voivodeships" in ans.explanation
        assert "true" in ans.explanation

def test_voivodeship_partial_contains_keeps_old_substring_behavior():
    result = answer(VOIVODESHIP_CONFIG, "Łódzkie", contains_partial(VOIVODESHIP_CONFIG, "borders_voivodeship", "Pomorskie"))

    assert result is not None
    assert result.answer is True
    assert "borders_voivodeship" in result.relations


def test_generic_boolean_any_all_and_self_neighbor_semantics():
    any_border_starts_with_a = {
        "operator": "any",
        "items": left(US_STATE_CONFIG, "borders_state"),
        "condition": {"operator": "starts_with", "left": {"entity": "item", "relation": "name"}, "value": "A"},
    }
    all_california_waters_are_oceans = {
        "operator": "all",
        "items": left(US_STATE_CONFIG, "water_access"),
        "condition": {"operator": "contains_text", "left": {"entity": "item", "relation": "name"}, "value": "Ocean"},
    }
    self_neighbor = contains(VOIVODESHIP_CONFIG, "borders_voivodeship", "Małopolskie")

    assert answer(US_STATE_CONFIG, "California", any_border_starts_with_a).answer is True
    assert answer(US_STATE_CONFIG, "California", all_california_waters_are_oceans).answer is True
    assert answer(VOIVODESHIP_CONFIG, "Małopolskie", self_neighbor).answer is False


def test_generic_mixed_sqlite_and_unsupported_conditions_fallback_only_when_needed():
    true_sql = contains(US_STATE_CONFIG, "borders_state", "Oregon")
    false_sql = contains(US_STATE_CONFIG, "borders_state", "Florida")
    unknown = contains(US_STATE_CONFIG, "made_up_relation", "anything")

    assert answer(US_STATE_CONFIG, "California", {"operator": "and", "conditions": [true_sql, unknown]}) is None
    assert answer(US_STATE_CONFIG, "California", {"operator": "or", "conditions": [false_sql, unknown]}) is None
    assert answer(US_STATE_CONFIG, "California", {"operator": "and", "conditions": [false_sql, unknown]}).answer is False
    assert answer(US_STATE_CONFIG, "California", {"operator": "or", "conditions": [true_sql, unknown]}).answer is True


@pytest.mark.parametrize(
    "bad_plan",
    [
        {},
        {"operator": "and", "conditions": []},
        {"operator": "contains", "left": left(POWIAT_CONFIG, "registration_plates")},
        {"operator": "greater_than", "left": left(VOIVODESHIP_CONFIG, "population"), "right": "many"},
        {"operator": "made_up", "left": left(US_STATE_CONFIG, "region"), "value": "West"},
    ],
)
def test_invalid_generic_local_plans_do_not_answer(bad_plan):
    assert answer(US_STATE_CONFIG, "California", bad_plan) is None


def test_us_states_river_highway_and_nickname_normalization():
    # Rivers with/without "River" suffix
    assert answer(US_STATE_CONFIG, "Mississippi", contains(US_STATE_CONFIG, "major_rivers", "Mississippi River")).answer is True
    assert answer(US_STATE_CONFIG, "Mississippi", contains(US_STATE_CONFIG, "major_rivers", "Mississippi")).answer is True
    assert answer(US_STATE_CONFIG, "Colorado", contains(US_STATE_CONFIG, "major_rivers", "Colorado River")).answer is True

    # Highways with "Interstate X" vs "I-X"
    assert answer(US_STATE_CONFIG, "New York", contains(US_STATE_CONFIG, "major_highways", "Interstate 95")).answer is True
    assert answer(US_STATE_CONFIG, "California", contains(US_STATE_CONFIG, "major_highways", "Interstate 80")).answer is True

    # Nicknames with/without leading "The"
    assert answer(US_STATE_CONFIG, "California", equals(US_STATE_CONFIG, "nickname", "Golden State")).answer is True
    assert answer(US_STATE_CONFIG, "California", equals(US_STATE_CONFIG, "nickname", "The Golden State")).answer is True
    assert answer(US_STATE_CONFIG, "Texas", equals(US_STATE_CONFIG, "nickname", "Lone Star State")).answer is True


def test_powiat_registration_plate_code_length():
    # Kraków has 2-letter codes (KR, KK, JR)
    assert answer(POWIAT_CONFIG, "Kraków", scalar(POWIAT_CONFIG, "char_count_equals", "registration_plates", 2)).answer is True
    assert answer(POWIAT_CONFIG, "Kraków", scalar(POWIAT_CONFIG, "char_count_equals", "registration_plates", 3)).answer is False

    # Powiat krakowski has 3-letter codes (KRA)
    assert answer(POWIAT_CONFIG, "Powiat krakowski", scalar(POWIAT_CONFIG, "char_count_equals", "registration_plates", 3)).answer is True
    assert answer(POWIAT_CONFIG, "Powiat krakowski", scalar(POWIAT_CONFIG, "char_count_equals", "registration_plates", 2)).answer is False


@pytest.mark.parametrize(
    ("road", "voivodeship", "expected"),
    [
        ("A4", "Dolnośląskie", True),
        ("A4", "Śląskie", True),
        ("A4", "Małopolskie", True),
        ("A4", "Pomorskie", False),
        ("A1", "Pomorskie", True),
        ("A1", "Łódzkie", True),
        ("A1", "Podlaskie", False),
        ("S7", "Mazowieckie", True),
        ("S7", "Świętokrzyskie", True),
        ("S7", "Wielkopolskie", False),
    ],
)
def test_wojewodztwodle_major_roads(road, voivodeship, expected):
    plan = {
        "operator": "contains_exact",
        "left": left(VOIVODESHIP_CONFIG, "major_roads"),
        "right": {"value": road},
    }
    result = answer(VOIVODESHIP_CONFIG, voivodeship, plan)
    assert result is not None
    assert result.answer is expected
    assert "major_roads" in result.relations


@pytest.mark.parametrize("state, expected", [
    ("Mississippi", True), ("Louisiana", True), ("Alabama", True), ("Texas", True),
    ("Florida", True), ("Maine", True), ("California", False), ("Arizona", False),
])
def test_reported_atlantic_access_includes_gulf_coast(state, expected):
    from local_kb_question import analyze_question

    plan = analyze_question(
        "Does it have access to Atlantic Ocean?", US_STATE_CONFIG, use_cache=False,
    )
    result = execute_plan(US_STATE_CONFIG, state, plan)
    assert result is not None
    assert result.answer is expected


@pytest.mark.parametrize("question, state, expected", [
    ("Does the state border the Atlantic Ocean?", "Mississippi", True),
    ("Does it have access to the Atlantic Ocean?", "Mississippi", True),
    ("Is the state located on the East Coast?", "Mississippi", False),
    ("Does the state border the Atlantic Ocean?", "Florida", True),
    ("Is the state located on the East Coast?", "Florida", True),
    ("Does the state border the Atlantic Ocean?", "California", False),
    ("Is the state located on the East Coast?", "California", False),
])
def test_direct_atlantic_coast_remains_distinct_from_ocean_access(question, state, expected):
    from local_kb_question import analyze_question

    plan = analyze_question(question, US_STATE_CONFIG, use_cache=False)
    result = execute_plan(US_STATE_CONFIG, state, plan)
    assert result is not None
    assert result.answer is expected

@pytest.mark.parametrize("value", ["North East", "north-east", "Northeast"])
@pytest.mark.parametrize("state, expected", [
    ("New Jersey", True), ("Maine", True), ("Mississippi", False),
])
def test_reported_northeast_alias_matches_canonical_region(value, state, expected):
    plan = {
        "operator": "contains_exact",
        "left": left(US_STATE_CONFIG, "regional_labels"),
        "right": {"value": value},
    }
    result = answer(US_STATE_CONFIG, state, plan)
    assert result is not None
    assert result.answer is expected


@pytest.mark.parametrize("question", [
    "is it in the north east", "Is it in the north-east?", "Is it in the Northeast?",
])
@pytest.mark.parametrize("state, expected", [("New Jersey", True), ("Mississippi", False)])
def test_northeast_player_wording_evaluates_without_model(question, state, expected, monkeypatch):
    import local_kb_question

    def unexpected_provider(*args, **kwargs):
        pytest.fail("A bounded Census-region question must compile without a model")

    monkeypatch.setattr(local_kb_question, "gemini_json", unexpected_provider)
    plan = local_kb_question.analyze_question(question, US_STATE_CONFIG, use_cache=False)
    result = execute_plan(US_STATE_CONFIG, state, plan)
    assert result is not None
    assert result.answer is expected


@pytest.mark.parametrize("state, expected", [("New Jersey", False), ("Mississippi", True)])
def test_regional_alias_normalization_preserves_negation(state, expected):
    positive = {
        "operator": "contains_exact",
        "left": left(US_STATE_CONFIG, "regional_labels"),
        "right": {"value": "North East"},
    }
    result = answer(US_STATE_CONFIG, state, {"operator": "not", "condition": positive})
    assert result is not None
    assert result.answer is expected


@pytest.mark.parametrize("state, expected", [
    ("Mississippi", True), ("Maine", False), ("California", False),
])
def test_compound_ocean_access_keeps_the_second_condition(state, expected, monkeypatch):
    import local_kb_question

    def provider(*args, **kwargs):
        return {"route": "local", "plan": [
            {"operator": "contains_exact", "left": left(US_STATE_CONFIG, "water_access"), "right": {"value": "Atlantic Ocean"}},
            {"operator": "contains_exact", "left": left(US_STATE_CONFIG, "water_access"), "right": {"value": "Gulf of Mexico"}},
            {"operator": "or", "args": [0, 1]},
            {"operator": "equals", "left": left(US_STATE_CONFIG, "region"), "right": {"value": "South"}},
            {"operator": "and", "args": [2, 3]},
        ]}

    monkeypatch.setattr(local_kb_question, "gemini_json", provider)
    plan = local_kb_question.analyze_question(
        "Does it have access to the Atlantic Ocean and is it in the South?",
        US_STATE_CONFIG, use_cache=False,
    )
    result = execute_plan(US_STATE_CONFIG, state, plan)
    assert result is not None
    assert result.answer is expected


@pytest.mark.parametrize("queried_name", [
    "Braniewski powiat",
    "braniewski powiat",
    "Powiat braniewski",
    "Braniewski county",
    "powiatu braniewskiego",
])
def test_reported_powiat_suffix_identity_and_explanation(queried_name):
    plan = {
        "operator": "equals",
        "left": left(POWIAT_CONFIG, "name"),
        "right": {"value": queried_name},
    }
    hit = answer(POWIAT_CONFIG, "Powiat braniewski", plan)
    assert hit is not None
    assert hit.answer is True
    assert hit.explanation.startswith("Yes")
    assert "Powiat braniewski" in hit.explanation

    miss = answer(POWIAT_CONFIG, "Powiat kępiński", plan)
    assert miss is not None
    assert miss.answer is False
    assert miss.explanation.startswith("No")
    assert "not" in miss.explanation.lower()
    assert "Powiat braniewski" in miss.explanation
    assert "kępiński" not in miss.explanation.casefold()


@pytest.mark.parametrize("question", [
    "Is it Braniewski powiat",
    "Is it Braniewski county?",
    "Czy to powiat braniewski?",
    "Czy to braniewski powiat?",
])
def test_reported_powiat_identity_question_evaluates_without_model(question, monkeypatch):
    import local_kb_question

    def unexpected_provider(*args, **kwargs):
        pytest.fail("Powiat identity question must compile and evaluate without a model")

    monkeypatch.setattr(local_kb_question, "gemini_json", unexpected_provider)
    plan = local_kb_question.analyze_question(question, POWIAT_CONFIG, use_cache=False)
    hit = execute_plan(POWIAT_CONFIG, "Powiat braniewski", plan)
    assert hit is not None
    assert hit.answer is True
    assert plan.original_question == question
    assert hit.explanation.startswith("Yes")
    assert "Powiat braniewski" in hit.explanation

    miss = execute_plan(POWIAT_CONFIG, "Powiat kępiński", plan)
    assert miss is not None
    assert miss.answer is False
    assert miss.explanation.startswith("No")
    assert "not" in miss.explanation.lower()
    assert "Powiat braniewski" in miss.explanation
    assert "kępiński" not in miss.explanation.casefold()


@pytest.mark.anyio
async def test_powiatdle_analyze_and_answer_locally_does_not_redact_candidate_on_name_check(monkeypatch):
    import powiatdle.utils as putils
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    class DummyRepo:
        def __init__(self, session):
            pass

        async def get(self, powiat_id):
            return SimpleNamespace(id=powiat_id, nazwa="Powiat braniewski")

    monkeypatch.setattr(putils, "PowiatRepository", DummyRepo)
    monkeypatch.setattr(
        putils,
        "analyze_question",
        lambda q, cfg, **kw: QuestionPlan(
            original_question=q,
            valid=True,
            supported=True,
            improved_question=q,
            explanation=None,
            plan={
                "operator": "equals",
                "left": {"entity": "target_powiat", "relation": "name"},
                "right": {"value": "Braniewski powiat"},
            },
        ),
    )
    res, _ = await putils.analyze_and_answer_locally(
        "Is it Braniewski powiat", SimpleNamespace(id=199, powiat_id=1), None, AsyncMock()
    )
    assert res is not None
    assert res.answer is True
    assert res.explanation.startswith("Yes")
    assert "Powiat braniewski" in res.explanation


@pytest.mark.anyio
async def test_powiat_local_answer_redacts_target_in_english(monkeypatch):
    import powiatdle.utils as putils
    from types import SimpleNamespace
    from unittest.mock import AsyncMock

    class DummyRepo:
        def __init__(self, session):
            pass

        async def get(self, powiat_id):
            return SimpleNamespace(id=powiat_id, nazwa="Kraków")

    monkeypatch.setattr(putils, "PowiatRepository", DummyRepo)
    result, _ = await putils.analyze_and_answer_locally(
        "Czy to miasto na prawach powiatu?", SimpleNamespace(id=1, powiat_id=1), None, AsyncMock()
    )
    assert result.answer is True
    assert "Kraków" not in result.explanation
    assert "county" in result.explanation
    assert result.original_question == "Czy to miasto na prawach powiatu?"


@pytest.mark.parametrize("question", [
    "does the voidvoship that it lies in have the vistula river in it",
    "Does the voivodeship that it lies in have the Vistula river in it?",
    "Czy przez województwo, w którym leży ten powiat, przepływa Wisła?",
    "Czy województwo w którym leży ma rzekę Wisłę?",
])
@pytest.mark.parametrize("powiat, expected", [
    ("Powiat kępiński", False),
    ("Powiat krakowski", True),
])
def test_reported_powiat_parent_voivodeship_river_evaluates_locally_without_model(
    question, powiat, expected, monkeypatch
):
    import local_kb_question

    def unexpected_provider(*args, **kwargs):
        pytest.fail("Parent-voivodeship river query in Powiatdle must compile and evaluate locally")

    monkeypatch.setattr(local_kb_question, "gemini_json", unexpected_provider)
    plan = local_kb_question.analyze_question(question, POWIAT_CONFIG, use_cache=False)
    result = execute_plan(POWIAT_CONFIG, powiat, plan)
    assert result is not None
    assert result.answer is expected
    assert plan.original_question == question
    assert result.explanation.startswith("Yes" if expected else "No")
    assert "major rivers" in result.explanation
    assert "Wisła" in result.explanation


def test_powiatdle_fallback_prompt_includes_verified_parent_voivodeship_rivers():
    import powiatdle.utils as putils
    from schemas.powiatdle import PowiatQuestionEnhanced

    q = PowiatQuestionEnhanced(
        original_question="does the voidvoship that it lies in have the vistula river in it",
        question="does the voidvoship that it lies in have the vistula river in it",
        valid=True,
        intent="Check if parent voivodeship has the Vistula river",
        required_info="Voivodeship rivers",
    )
    system_prompt, _ = putils.answer_prompts(q, "Powiat kępiński", "Context chunk")
    assert "Wielkopolskie" in system_prompt
    assert "Noteć, Obra, Prosna, Warta" in system_prompt


def test_local_kb_clarification_is_spoiler_free():
    us_res = answer(US_STATE_CONFIG, "New Jersey", {
        "operator": "equals",
        "left": {"entity": "target_state", "relation": "is_coastal"},
        "right": {"value": True},
    })
    assert us_res is not None
    assert us_res.clarification == "The US state has coastal access."
    assert "New Jersey" not in us_res.clarification

    powiat_res = answer(POWIAT_CONFIG, "Bielsko-Biała", {
        "operator": "equals",
        "left": {"entity": "target_powiat", "relation": "is_city_county"},
        "right": {"value": True},
    })
    assert powiat_res is not None
    assert powiat_res.clarification == "The county is a city with county rights."
    assert "Bielsko" not in powiat_res.clarification


def test_is_direct_name_win_plan_helper():
    from game_logic import is_direct_name_win_plan

    assert is_direct_name_win_plan(
        True,
        True,
        question_plan({
            "operator": "equals",
            "left": {"entity": "target_state", "relation": "name"},
            "right": {"value": "Texas"},
        }),
    ) is True
    assert is_direct_name_win_plan(
        True,
        False,
        question_plan({
            "operator": "equals",
            "left": {"entity": "target_state", "relation": "name"},
            "right": {"value": "Texas"},
        }),
    ) is False
    assert is_direct_name_win_plan(
        True,
        True,
        question_plan({
            "operator": "equals",
            "left": {"entity": "target_voivodeship", "relation": "name"},
            "right": {"entity": "target_voivodeship", "relation": "seat"},
        }),
    ) is False


@pytest.mark.parametrize("state, right_val, expected", [
    ("New Jersey", True, True),
    ("New Jersey", "true", True),
    ("New Jersey", False, False),
    ("Mississippi", True, True),
    ("Kansas", True, False),
    ("Kansas", False, True),
])
def test_us_state_is_coastal_boolean_vs_integer(state, right_val, expected):
    result = answer(US_STATE_CONFIG, state, {
        "operator": "equals",
        "left": {"entity": "target_state", "relation": "is_coastal"},
        "right": {"value": right_val},
    })
    assert result is not None
    assert result.answer is expected


def test_us_state_landlocked_negation_with_boolean():
    result = answer(US_STATE_CONFIG, "New Jersey", {
        "operator": "not",
        "condition": {
            "operator": "equals",
            "left": {"entity": "target_state", "relation": "is_coastal"},
            "right": {"value": True},
        },
    })
    assert result is not None
    assert result.answer is False


@pytest.mark.parametrize("powiat, right_val, expected", [
    ("Bielsko-Biała", True, True),
    ("Bielsko-Biała", False, False),
    ("Powiat piotrkowski", True, False),
    ("Powiat piotrkowski", False, True),
])
def test_powiat_is_city_county_boolean_vs_integer(powiat, right_val, expected):
    result = answer(POWIAT_CONFIG, powiat, {
        "operator": "equals",
        "left": {"entity": "target_powiat", "relation": "is_city_county"},
        "right": {"value": right_val},
    })
    assert result is not None
    assert result.answer is expected


def test_wojewodztwo_seat_english_polish_alias():
    result = answer(VOIVODESHIP_CONFIG, "Mazowieckie", {
        "operator": "equals",
        "left": {"entity": "target_voivodeship", "relation": "seat"},
        "right": {"value": "Warsaw"},
    })
    assert result is not None
    assert result.answer is True


def test_wojewodztwo_name_not_equal_to_own_seat():
    result = answer(VOIVODESHIP_CONFIG, "Mazowieckie", {
        "operator": "equals",
        "left": {"entity": "target_voivodeship", "relation": "name"},
        "right": {"entity": "target_voivodeship", "relation": "seat"},
    })
    assert result is not None
    assert result.answer is False


@pytest.mark.parametrize("relation", ["historical_partitions", "historical_regions"])
@pytest.mark.parametrize("powiat, expected", [
    ("Powiat piotrkowski", True),
    ("Powiat poznański", False),
])
def test_powiat_congress_poland_alias(relation, powiat, expected):
    result = answer(POWIAT_CONFIG, powiat, {
        "operator": "contains_exact",
        "left": {"entity": "target_powiat", "relation": relation},
        "right": {"value": "Congress Poland"},
    })
    assert result is not None
    assert result.answer is expected


def test_powiat_inverted_word_order_in_contains_text():
    result = answer(POWIAT_CONFIG, "Powiat braniewski", {
        "operator": "contains_text",
        "left": {"entity": "target_powiat", "relation": "name"},
        "right": {"value": "Braniewski powiat"},
    })
    assert result is not None
    assert result.answer is True


def test_powiat_parent_voivodeship_is_coastal_uses_voivodeship_not_powiat():
    # Powiat kartuski has no Baltic coastline, but its voivodeship (Pomorskie) is coastal.
    result = answer(POWIAT_CONFIG, "Powiat kartuski", {
        "operator": "equals",
        "left": {"entity": "target_voivodeship", "relation": "is_coastal"},
        "right": {"value": True},
    })
    assert result is not None
    assert result.answer is True
    assert result.clarification == "The voivodeship has Baltic Sea coastline."


def test_powiat_inverted_truth_clarification_for_false_literal():
    # Asking "is it landlocked?" via is_coastal == False on a coastal US state (California -> False)
    result = answer(US_STATE_CONFIG, "California", {
        "operator": "equals",
        "left": {"entity": "target_state", "relation": "is_coastal"},
        "right": {"value": False},
    })
    assert result is not None
    assert result.answer is False
    assert result.clarification == "The US state has coastal access."


def test_powiat_registration_plates_list_starts_with_and_clarification():
    result = answer(POWIAT_CONFIG, "Powiat krakowski", {
        "operator": "starts_with",
        "left": {"entity": "target_powiat", "relation": "registration_plates"},
        "right": {"value": "KR"},
    })
    assert result is not None
    assert result.answer is True
    assert result.clarification == 'The county\'s license plates start with "KR".'


def test_powiat_historical_regions_english_and_unaccented_aliases():
    res_en = answer(POWIAT_CONFIG, "Powiat krakowski", {
        "operator": "contains_exact",
        "left": {"entity": "target_powiat", "relation": "historical_regions"},
        "right": {"value": "Lesser Poland"},
    })
    res_ascii = answer(POWIAT_CONFIG, "Powiat krakowski", {
        "operator": "contains_exact",
        "left": {"entity": "target_powiat", "relation": "historical_regions"},
        "right": {"value": "Malopolska"},
    })
    assert res_en is not None and res_en.answer is True
    assert res_en.clarification == "The county is in Lesser Poland."
    assert res_ascii is not None and res_ascii.answer is True


@pytest.mark.parametrize("operator", ["contains", "contains_exact", "contains_partial"])
@pytest.mark.parametrize("value", ["Zakon Krzyżacki", "Teutonic Order", "Prusy Wschodnie", "Zabór pruski"])
def test_wojewodztwo_unknown_historical_state_falls_back_instead_of_false_no(operator, value):
    result = answer(VOIVODESHIP_RUNTIME_CONFIG, "Warmińsko-Mazurskie", {
        "operator": operator,
        "left": {"entity": "target_voivodeship", "relation": "historical_region"},
        "right": {"value": value},
    })
    assert result is None


def test_wojewodztwo_known_historical_region_still_answers_deterministically():
    yes_res = answer(VOIVODESHIP_RUNTIME_CONFIG, "Warmińsko-Mazurskie", {
        "operator": "contains_exact",
        "left": {"entity": "target_voivodeship", "relation": "historical_region"},
        "right": {"value": "Warmia"},
    })
    no_res = answer(VOIVODESHIP_RUNTIME_CONFIG, "Małopolskie", {
        "operator": "contains_exact",
        "left": {"entity": "target_voivodeship", "relation": "historical_region"},
        "right": {"value": "Warmia"},
    })
    assert yes_res is not None and yes_res.answer is True
    assert no_res is not None and no_res.answer is False


@pytest.mark.parametrize("relation, value", [
    ("historical_regions", "Zakon Krzyżacki"),
    ("historical_regions", "Księstwo Warszawskie"),
    ("historical_partitions", "Księstwo Warszawskie"),
    ("historical_partitions", "Zakon Krzyżacki"),
    ("historical_partitions", "Duchy of Warsaw"),
])
def test_powiat_unknown_historical_state_falls_back_instead_of_false_no(relation, value):
    result = answer(POWIAT_CONFIG, "Powiat olsztyński", {
        "operator": "contains_exact",
        "left": {"entity": "target_powiat", "relation": relation},
        "right": {"value": value},
    })
    assert result is None


def test_powiat_known_historical_partition_still_answers_deterministically():
    res = answer(POWIAT_CONFIG, "Powiat olsztyński", {
        "operator": "contains_exact",
        "left": {"entity": "target_powiat", "relation": "historical_partitions"},
        "right": {"value": "Zabór pruski"},
    })
    assert res is not None and res.answer is True


def test_repair_powiat_historical_facts_fixes_stem_bugs_idempotently(tmp_path):
    import shutil
    import sqlite3
    from dataclasses import replace
    from scripts.powiat_repairs import repair_powiat_historical_facts

    copy_db = tmp_path / "powiat_facts.sqlite"
    shutil.copy2(POWIAT_CONFIG.db_path, copy_db)
    repaired_cfg = replace(POWIAT_CONFIG, db_path=copy_db)

    # First run applies fixes (may be >0 on un-repaired DB, 0 if already repaired); second run MUST be 0.
    repair_powiat_historical_facts(tmp_path)
    assert repair_powiat_historical_facts(tmp_path) == 0

    checks = [
        ("Powiat olsztyński", "historical_regions", "Warmia", True),
        ("Powiat olsztyński", "historical_regions", "Mazury", False),
        ("Powiat kartuski", "historical_regions", "Kaszuby", True),
        ("Powiat cieszyński", "historical_regions", "Śląsk Cieszyński", True),
        ("Powiat cieszyński", "historical_partitions", "Zabór austriacki", True),
        ("Powiat cieszyński", "historical_partitions", "Zabór pruski", False),
        ("Powiat cieszyński", "historical_partitions", "Ziemie Odzyskane", False),
        ("Powiat wąbrzeski", "historical_regions", "Ziemia chełmińska", True),
        ("Zielona Góra", "historical_regions", "Dolny Śląsk", True),
        ("Suwałki", "historical_regions", "Suwalszczyzna", True),
        ("Nowy Sącz", "historical_regions", "Beskidy", True),
        ("Krosno", "historical_regions", "Beskidy", True),
    ]
    for powiat_name, relation, value, expected in checks:
        res = answer(repaired_cfg, powiat_name, {
            "operator": "contains_exact",
            "left": {"entity": "target_powiat", "relation": relation},
            "right": {"value": value},
        })
        assert res is not None and res.answer is expected, f"{powiat_name} {relation} {value}: got {res}"

    with sqlite3.connect(copy_db) as conn:
        row = conn.execute(
            "SELECT region_name FROM powiat_landform_regions r JOIN powiats p ON p.id=r.powiat_id WHERE p.name='Powiat olsztyński'"
        ).fetchall()
        assert {r[0] for r in row} == {"Warmia", "Pojezierze Mazurskie"}


def test_powiat_seat_english_and_unaccented_aliases():
    res = answer(POWIAT_CONFIG, "Powiat wrocławski", {
        "operator": "equals",
        "left": {"entity": "target_powiat", "relation": "seat"},
        "right": {"value": "Wroclaw"},
    })
    assert res is not None and res.answer is True
    assert res.clarification == "The county's seat is Wroclaw."


def test_powiat_any_neighbor_city_county_clarification():
    result = answer(POWIAT_CONFIG, "Powiat krakowski", {
        "operator": "any",
        "items": {"entity": "target_powiat", "relation": "borders_powiat"},
        "condition": {"operator": "equals", "left": {"entity": "item", "relation": "is_city_county"}, "right": {"value": 1}},
    })
    assert result is not None
    assert result.answer is True
    assert result.clarification == "The county borders a city with county rights."


def test_contains_text_on_name_does_not_trigger_auto_guess():
    from game_logic import is_direct_name_win_plan
    plan = question_plan({
        "operator": "contains_text",
        "left": {"entity": "target_powiat", "relation": "name"},
        "right": {"value": "krak"},
    })
    assert is_direct_name_win_plan(True, True, plan) is False


def test_powiat_gmina_counts_in_local_config():
    assert "urban_gmina_count" in POWIAT_CONFIG.scalar_relations
    assert "rural_gmina_count" in POWIAT_CONFIG.scalar_relations


@pytest.mark.parametrize(
    ("raw_name", "canonical"),
    [
        ("Lower Silesia", "Dolnośląskie"),
        ("Kuyavian-Pomeranian Voivodeship", "Kujawsko-Pomorskie"),
        ("Lublin Voivodeship", "Lubelskie"),
        ("Lubusz", "Lubuskie"),
        ("Lodz Province", "Łódzkie"),
        ("Lesser Poland", "Małopolskie"),
        ("Masovian Voivodeship", "Mazowieckie"),
        ("Opole Silesia", "Opolskie"),
        ("Subcarpathian", "Podkarpackie"),
        ("Podlachian", "Podlaskie"),
        ("Pomeranian Voivodeship", "Pomorskie"),
        ("Silesia", "Śląskie"),
        ("Holy Cross", "Świętokrzyskie"),
        ("Warmian-Masurian", "Warmińsko-Mazurskie"),
        ("Warmia-Masuria", "Warmińsko-Mazurskie"),
        ("Greater Poland", "Wielkopolskie"),
        ("West Pomeranian", "Zachodniopomorskie"),
    ],
)
def test_voivodeship_english_aliases_resolve_canonically(raw_name, canonical):
    from voivodeship_names import resolve_voivodeship_name

    assert resolve_voivodeship_name(raw_name) == canonical


def test_wojewodztwo_warminsko_mazurskie_matches_english_or_query():
    result = answer(
        VOIVODESHIP_CONFIG,
        "Warmińsko-Mazurskie",
        {
            "operator": "or",
            "conditions": [
                {
                    "operator": "equals",
                    "left": {"entity": "target_voivodeship", "relation": "name"},
                    "right": {"value": "Warmian-Masurian"},
                },
                {
                    "operator": "equals",
                    "left": {"entity": "target_voivodeship", "relation": "name"},
                    "right": {"value": "Podlaskie"},
                },
            ],
        },
    )
    assert result is not None
    assert result.answer is True
    assert "Warmińsko-Mazurskie" in result.explanation or "Warmian-Masurian" in result.explanation


@pytest.mark.parametrize(
    ("target_entity", "alias_label", "expected"),
    [
        ("Zachodniopomorskie", "northwestern Poland", True),
        ("Małopolskie", "southern Poland", True),
        ("Mazowieckie", "middle part of Poland", True),
        ("Podlaskie", "northeastern Poland", True),
        ("Lubelskie", "southeastern Poland", True),
        ("Dolnośląskie", "southwestern Poland", True),
        ("Pomorskie", "southern Poland", False),
    ],
)
def test_voivodeship_english_directional_regional_labels(target_entity, alias_label, expected):
    result = answer(
        VOIVODESHIP_CONFIG,
        target_entity,
        contains(VOIVODESHIP_CONFIG, "regional_labels", alias_label),
    )
    assert result is not None
    assert result.answer is expected


def test_10d_audit_regional_fixes(monkeypatch):
    import local_kb_question

    def unexpected_provider(*args, **kwargs):
        pytest.fail("Template-compiled regional query must not invoke Gemini")

    monkeypatch.setattr(local_kb_question, "gemini_json", unexpected_provider)

    # 1. Arkansas has Mississippi in major_rivers
    ark = answer(US_STATE_CONFIG, "Arkansas", contains(US_STATE_CONFIG, "major_rivers", "Mississippi"))
    assert ark is not None
    assert ark.answer is True

    # 2. Minnesota "is it landlocked" compiles to is_coastal == 0 -> True
    plan_ll = local_kb_question.analyze_question("is it landlocked", US_STATE_CONFIG, use_cache=False)
    assert plan_ll.valid is True and plan_ll.supported is True
    res_ll = execute_plan(US_STATE_CONFIG, "Minnesota", plan_ll)
    assert res_ll is not None and res_ll.answer is True
    assert res_ll.clarification == "The US state is landlocked."

    # 3. Bare concatenated US state name "northDAKOTA" compiles and evaluates
    plan_nd = local_kb_question.analyze_question("northDAKOTA", US_STATE_CONFIG, use_cache=False)
    assert plan_nd.valid is True and plan_nd.supported is True
    assert execute_plan(US_STATE_CONFIG, "North Dakota", plan_nd).answer is True
    assert execute_plan(US_STATE_CONFIG, "South Dakota", plan_nd).answer is False

    # 4. Powiatdle Powiat łobeski starts_with A-M strips "Powiat " and folds Ł -> l
    p_am = {
        "operator": "or",
        "conditions": [
            {"operator": "starts_with", "left": {"entity": "target_powiat", "relation": "name"}, "right": {"value": ch}}
            for ch in "ABCDEFGHIJKLM"
        ],
    }
    res_lob = answer(POWIAT_CONFIG, "Powiat łobeski", p_am)
    assert res_lob is not None and res_lob.answer is True

    res_stg = answer(POWIAT_CONFIG, "Powiat stargardzki", p_am)
    assert res_stg is not None and res_stg.answer is False
    assert res_stg.explanation.count("Powiat stargardzki: name: Powiat stargardzki") == 1

    # 5. local_kb clarification handles exists(borders_powiat), singular "1 word", and hides list literals
    res_exists = answer(POWIAT_CONFIG, "Powiat łobeski", {"operator": "exists", "left": {"entity": "target_powiat", "relation": "borders_powiat"}})
    assert res_exists is not None and res_exists.clarification == "The county borders another county."

    res_1w = answer(US_STATE_CONFIG, "Texas", {"operator": "word_count_greater_than", "left": {"entity": "target_state", "relation": "name"}, "right": {"value": 1}})
    assert res_1w is not None and res_1w.clarification == "The US state's name does not have more than 1 word."

    from local_kb.clarification import build_clarification
    assert build_clarification(
        POWIAT_CONFIG,
        question_plan({"operator": "equals", "left": {"entity": "target_powiat", "relation": "voivodeship"}, "right": {"value": ["Wielkopolskie"]}}),
        False,
    ) is None
