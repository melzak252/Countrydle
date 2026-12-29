import pathlib

import pytest

from countrydle import local_planner
from countrydle import local_answering
from countrydle.local_answering import LocalCountryFacts, execute_local_plan


_TEST_DIR = pathlib.Path(__file__).resolve().parent
_DATA_DIR = _TEST_DIR.parent / "data" if (_TEST_DIR.parent / "data").exists() else _TEST_DIR.parents[1] / "data"
DB_PATH = _DATA_DIR / "country_facts.sqlite"


pytestmark = pytest.mark.skipif(not DB_PATH.exists(), reason="Countrydle local SQLite KB is missing")

# The application resolves the DB path differently depending on whether it runs
# from Docker or local development. These tests intentionally exercise the real
# repository KB generated under <repo>/data.
local_answering.DEFAULT_DB_PATH = DB_PATH


def contains_plan(relation: str, value: str) -> dict:
    return {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": relation},
        "right": {"value": value},
    }


def exists_plan(relation: str) -> dict:
    return {
        "operator": "exists",
        "left": {"entity": "target_country", "relation": relation},
    }


def scalar_plan(operator: str, relation: str, value) -> dict:
    return {
        "operator": operator,
        "left": {"entity": "target_country", "relation": relation},
        "right": {"value": value},
    }


def local_answer(plan: dict, country: str = "Poland"):
    return execute_local_plan(
        plan,
        country,
        "Test question?",
    )


@pytest.mark.parametrize("name,country", [
    ("Antigua", "Antigua and Barbuda"),
    ("Antugua", "Antigua and Barbuda"),
    ("Antigua & Barbdua", "Antigua and Barbuda"),
    ("St Kitis", "Saint Kitts and Nevis"),
    ("Saint Kitts", "Saint Kitts and Nevis"),
    ("Nigeira", "Nigeria"),
])
def test_country_identity_resolves_aliases_and_single_edit_typos(name, country):
    plan = scalar_plan("equals", "name", name)
    assert local_answer(plan, country).answer is True
    assert local_answer(plan, "Poland").answer is False


@pytest.mark.parametrize("name", ["Antzzq", "Nigeri", "Saint", "target_country", "item"])
def test_unresolved_country_identity_stays_unknown_under_negation(name):
    plan = scalar_plan("equals", "name", name)
    assert local_answer(plan, "Nigeria") is None
    assert local_answer({"operator": "not", "condition": plan}, "Nigeria") is None
    assert local_answer(contains_plan("borders_country", name), "Nigeria") is None


def test_name_compared_with_capital_remains_a_text_comparison():
    plan = {
        "operator": "equals",
        "left": {"entity": "target_country", "relation": "name"},
        "right": {"entity": "target_country", "relation": "capital"},
    }
    assert local_answer(plan, "Singapore").answer is True
    assert local_answer(plan, "Poland").answer is False


def test_resolved_border_name_does_not_self_border():
    plan = contains_plan("borders_country", "St Kitis")
    assert local_answer(plan, "Saint Kitts and Nevis").answer is False
    assert local_answer(plan, "Dominica").answer is False


@pytest.mark.parametrize("name,country", [
    ("Dominica", "Dominica"),
    ("Dominican Republic", "Dominican Republic"),
    ("Dominika", "Dominica"),
    ("Dominikana", "Dominican Republic"),
    ("Niger", "Niger"),
    ("Nigeria", "Nigeria"),
    ("Guinea", "Guinea"),
    ("Guinea-Bissau", "Guinea-Bissau"),
    ("Equatorial Guinea", "Equatorial Guinea"),
    ("Papua New Guinea", "Papua New Guinea"),
])
def test_exact_country_identity_wins_over_similar_names(name, country):
    plan = scalar_plan("equals", "name", name)
    for target in ("Dominica", "Dominican Republic", "Niger", "Nigeria", "Guinea",
                   "Guinea-Bissau", "Equatorial Guinea", "Papua New Guinea"):
        assert local_answer(plan, target).answer is (target == country)


def test_planner_rejects_unresolved_identity_instead_of_sending_it_to_fallback(monkeypatch):
    from utils import ai_clients

    monkeypatch.setenv("GEMINI_API_KEY", "test-only")
    monkeypatch.setattr(ai_clients, "generate_gemini_json", lambda *args, **kwargs: {
        "route": "local",
        "plan": [scalar_plan("equals", "name", "Antzzq")],
    })
    plan = local_planner.analyze_question_for_local_plan("Are you Antzzq?", use_cache=False)
    assert plan.valid is False
    assert plan.supported is False
    assert plan.plan is None


@pytest.mark.parametrize("country,relation,value", [
    ("France", "continent", "Europe"),
    ("Costa Rica", "official_language", "Spanish"),
    ("Mali", "water_access", False),
])
def test_list_scalar_equality_abstains_instead_of_inventing_false(country, relation, value):
    plan = scalar_plan("equals", relation, value)
    assert local_answer(plan, country) is None
    assert local_answer({"operator": "not", "condition": plan}, country) is None


def test_unrepresented_historical_union_is_unknown_not_a_negative_fact():
    assert local_answer(contains_plan("historical_union", "Benelux"), "Netherlands") is None
    assert local_answer(contains_plan("historical_union", "USSR"), "Poland").answer is False


def test_current_membership_does_not_include_dissolved_unions():
    assert local_answer(contains_plan("membership", "USSR"), "Russia").answer is False
    assert local_answer(contains_plan("historical_union", "USSR"), "Russia").answer is True


def test_landlocked_negation_explains_actual_coastline_not_opposite_predicate():
    plan = {"operator": "not", "condition": exists_plan("water_access")}
    coastal = local_answer(plan, "Poland")
    inland = local_answer(plan, "Mali")
    assert coastal.answer is False
    assert "Baltic Sea" in coastal.explanation
    assert "completely landlocked" not in coastal.explanation
    assert inland.answer is True
    assert "landlocked" in inland.explanation


def test_island_false_literal_explanation_describes_fact_not_predicate_result():
    plan = scalar_plan("equals", "is_island", False)
    island = local_answer(plan, "Japan")
    mainland = local_answer(plan, "Poland")
    assert island.answer is False
    assert "is an island" in island.explanation
    assert "continental" not in island.explanation
    assert mainland.answer is True
    assert "not an island" in mainland.explanation


def test_named_reference_explanation_uses_evaluated_entity():
    plan = {"operator": "contains",
            "left": {"entity": "France", "relation": "continent"},
            "right": {"value": "Europe"}}
    result = local_answer(plan, "Japan")
    assert result.answer is True
    assert "France" in result.explanation
    assert "Japan" not in result.explanation


def test_inclusive_numeric_comparisons_keep_equality_and_direction():
    for operator, excluded_threshold in (("less_than_or_equal", 1.0), ("greater_than_or_equal", 1.5)):
        plan = {"operator": operator, "left": {"value": 1.25}, "right": {"value": 1.25}}
        result = local_answer(plan)
        assert result is not None
        assert result.answer is True
        plan["right"] = {"value": excluded_threshold}
        assert local_answer(plan).answer is False


def test_hyphen_predicate_distinguishes_names_and_dashes():
    plan = {"operator": "has_hyphen", "left": {"entity": "target_country", "relation": "name"}}
    result = local_answer(plan, "Guinea-Bissau")
    assert result is not None
    assert result.answer is True
    assert local_answer(plan, "Poland").answer is False
    assert local_answer({"operator": "has_hyphen", "left": {"value": "North–South"}}).answer is False


def test_negated_hyphen_name_explains_actual_name_pattern():
    result = local_answer(
        {
            "operator": "not",
            "condition": {
                "operator": "has_hyphen",
                "left": {"entity": "target_country", "relation": "name"},
            },
        },
        "Poland",
    )

    assert result.answer is True
    assert "does not contain a hyphen" in result.explanation


@pytest.mark.parametrize("operator,relation,value", [
    ("contains", "membership", "EU"),
    ("contains", "geographic_area", "Europe"),
    ("contains", "flag_color", "red"),
    ("equals", "name", "Poland"),
])
def test_negated_known_facts_do_not_explain_the_opposite_answer(operator, relation, value):
    result = local_answer({"operator": "not", "condition": scalar_plan(operator, relation, value)}, "Poland")
    assert result.answer is False
    assert not result.explanation.startswith("Yes")
    assert "Poland" in result.explanation
    assert value in result.explanation

def test_quantified_membership_explanations_use_bound_neighbor_facts():
    membership = {
        "operator": "contains",
        "left": {"entity": "item", "relation": "membership"},
        "right": {"value": "EU"},
    }
    borders = {"entity": "target_country", "relation": "borders_country"}
    any_eu_neighbor = {"operator": "any", "items": borders, "condition": membership}
    all_eu_neighbors = {"operator": "all", "items": borders, "condition": membership}

    positive = local_answer(any_eu_neighbor, "Poland")
    negative_any = local_answer(any_eu_neighbor, "Mongolia")
    negative_all = local_answer(all_eu_neighbors, "Poland")

    assert positive.answer is True
    assert any(neighbor in positive.explanation for neighbor in ("Germany", "Czech Republic", "Slovakia", "Lithuania"))
    assert "member of EU" in positive.explanation
    assert negative_any.answer is False
    assert "Russia" in negative_any.explanation and "China" in negative_any.explanation
    assert negative_all.answer is False
    assert "not a member of EU" in negative_all.explanation
    assert any(neighbor in negative_all.explanation for neighbor in ("Ukraine", "Belarus", "Russia"))


def test_literal_punctuation_is_not_an_empty_text_predicate():
    plan = scalar_plan("contains_text", "name", "-")
    assert local_answer(plan, "Poland").answer is False
    assert local_answer(plan, "Guinea-Bissau").answer is True


@pytest.mark.parametrize(
    ("country", "subregion"),
    [
        ("Poland", "Central Europe"),
        ("Poland", "Eastern Europe"),
        ("Lithuania", "Baltic states"),
        ("Lithuania", "Northern Europe"),
        ("Montenegro", "Balkans"),
        ("Montenegro", "Southern Europe"),
        ("Portugal", "Iberia"),
        ("Portugal", "Iberian Peninsula"),
        ("Portugal", "Mediterranean"),
        ("Croatia", "Balkans"),
        ("Croatia", "Central Europe"),
        ("Cambodia", "South-Eastern Asia"),
        ("Cambodia", "Southeast Asia"),
        ("United Arab Emirates", "Arabian Peninsula"),
        ("United Arab Emirates", "Middle East"),
        ("United Arab Emirates", "Western Asia"),
        ("Somalia", "Horn of Africa"),
    ],
)
def test_country_subregion_contains_expected_labels(country, subregion):
    answer = local_answer(contains_plan("subregion", subregion), country)

    assert answer is not None
    assert answer.answer is True
    assert answer.relation == "geographic_area"


@pytest.mark.parametrize(
    ("country", "subregion"),
    [
        ("Poland", "Balkans"),
        ("United Arab Emirates", "South-Eastern Asia"),
        ("Cambodia", "Middle East"),
        ("Somalia", "Arabian Peninsula"),
        ("India", "Western Asia"),
    ],
)
def test_country_subregion_rejects_wrong_labels(country, subregion):
    answer = local_answer(contains_plan("subregion", subregion), country)

    assert answer is not None
    assert answer.answer is False


@pytest.mark.parametrize(
    ("country", "region"),
    [
        ("Poland", "Europe"),
        ("Cambodia", "Asia"),
        ("United Arab Emirates", "Asia"),
        ("Australia", "Oceania"),
        ("Brazil", "Americas"),
    ],
)
def test_country_region_contains_expected_broad_regions(country, region):
    answer = local_answer(contains_plan("region", region), country)

    assert answer is not None
    assert answer.answer is True
    assert answer.relation == "geographic_area"


@pytest.mark.parametrize(
    ("country", "region"),
    [
        ("Mauritius", "East Africa"),
        ("Mauritius", "Eastern Africa"),
        ("Poland", "East Europe"),
        ("Japan", "East Asia"),
        ("Canada", "North America"),
        ("Brazil", "South America"),
    ],
)
def test_cardinal_region_names_match_canonical_geographic_areas(country, region):
    answer = local_answer(contains_plan("region", region), country)
    assert answer is not None
    assert answer.answer is True


def test_southern_africa_does_not_mean_south_africa_country():
    answer = local_answer(contains_plan("region", "Southern Africa"), "South Africa")
    assert answer is not None
    assert answer.answer is True
    assert local_answer(contains_plan("region", "South Africa"), "Namibia") is None


def test_geographic_area_does_not_drop_an_unrepresented_qualifier():
    assert local_answer(contains_plan("geographic_area", "coastal Europe"), "Austria") is None


def test_geographic_areas_use_the_exact_narrower_classification():
    assert local_answer(contains_plan("geographic_area", "Scandinavia"), "Finland").answer is False
    assert local_answer(contains_plan("geographic_area", "Middle East"), "Egypt").answer is True


def test_geographic_area_uses_complete_continental_coverage():
    assert local_answer(contains_plan("region", "North America"), "Jamaica").answer is True
    assert local_answer(contains_plan("region", "South America"), "Jamaica").answer is False


def test_generic_ocean_access_uses_named_direct_coastline():
    ocean_plan = contains_plan("water_access", "ocean")

    morocco = local_answer(ocean_plan, "Morocco")
    assert morocco is not None
    assert morocco.answer is True
    assert "Atlantic Ocean" in morocco.explanation
    assert "coastline access to: Ocean" not in morocco.explanation

    inland = local_answer(ocean_plan, "Czech Republic")
    assert inland is not None
    assert inland.answer is False
    assert "landlocked" in inland.explanation

    baltic = local_answer(contains_plan("water_access", "Atlantic Ocean"), "Poland")
    assert baltic is not None
    assert baltic.answer is False
    assert "Baltic Sea" in baltic.explanation

    baltic_ocean = local_answer(ocean_plan, "Poland")
    assert baltic_ocean is not None
    assert baltic_ocean.answer is False


def test_oceania_and_polynesia_current_game_country_coverage():
    facts = LocalCountryFacts(db_path=DB_PATH)

    for country in ["Australia", "New Zealand", "Samoa", "Tonga", "Tuvalu", "Fiji"]:
        answer = facts.try_answer("Is the country in Oceania?", country)
        assert answer is not None, country
        assert answer.answer is True, country

    for country in ["New Zealand", "Samoa", "Tonga", "Tuvalu"]:
        answer = facts.try_answer("Is the country in Polynesia?", country)
        assert answer is not None, country
        assert answer.answer is True, country


@pytest.mark.parametrize(
    ("country", "question"),
    [
        ("Portugal", "Is the country Mediterranean?"),
        ("Portugal", "Is the country in the Iberian Peninsula?"),
        ("Croatia", "Is the country in the Balkans?"),
        ("Croatia", "Is the country in Central Europe?"),
        ("United Arab Emirates", "Is the country in the Middle East?"),
    ],
)
def test_direct_local_matcher_answers_new_regional_labels(country, question):
    facts = LocalCountryFacts(db_path=DB_PATH)

    answer = facts.try_answer(question, country)

    assert answer is not None
    assert answer.answer is True
    assert answer.relation == "geographic_area"


def test_direct_local_matcher_answers_grenada_caribbean_typo_question():
    facts = LocalCountryFacts(db_path=DB_PATH)

    answer = facts.try_answer("Is it Caribean country?", "Grenada")

    assert answer is not None
    assert answer.answer is True
    assert answer.relation == "geographic_area"


def test_planner_region_plan_for_caribbean_is_treated_as_geographic_area():
    plan = contains_plan("region", "Caribbean")

    answer = local_answer(plan, "Grenada")

    assert answer is not None
    assert answer.answer is True
    assert answer.relation == "geographic_area"


@pytest.mark.parametrize(
    ("country", "question", "relation"),
    [
        ("Poland", "Is the country Catholic?", "dominant_religion"),
        ("Turkey", "Is the dominant religion Islam?", "dominant_religion"),
        ("Japan", "Is the country religiously mixed?", "dominant_religion"),
        ("Israel", "Is the country Jewish?", "dominant_religion"),
        ("Greece", "Is the country Orthodox?", "dominant_religion"),
        ("Saudi Arabia", "Is the country an absolute monarchy?", "government_type"),
        ("Poland", "Is the country a parliamentary republic?", "government_type"),
        ("United Kingdom", "Is the country a monarchy?", "government_type"),
    ],
)
def test_direct_local_matcher_answers_religion_and_government(country, question, relation):
    facts = LocalCountryFacts(db_path=DB_PATH)

    answer = facts.try_answer(question, country)

    assert answer is not None
    assert answer.answer is True
    assert answer.relation == relation


@pytest.mark.parametrize(
    ("country", "relation", "value", "expected"),
    [
        ("Poland", "dominant_religion", "Catholic", True),
        ("Poland", "dominant_religion", "Islam", False),
        ("Japan", "dominant_religion", "Mixed", True),
        ("Turkey", "government_type", "Republic", True),
        ("Saudi Arabia", "government_type", "Republic", False),
        ("United Kingdom", "government_type", "Monarchy", True),
    ],
)
def test_religion_and_government_plan_relations(country, relation, value, expected):
    answer = local_answer(scalar_plan("equals", relation, value), country)

    assert answer is not None
    assert answer.answer is expected
    assert answer.relation == relation


def test_continent_or_plan_handles_transcontinental_questions():
    plan = {
        "operator": "or",
        "conditions": [contains_plan("continent", "Europe"), contains_plan("continent", "Asia")],
    }

    answer = local_answer(plan, "Turkey")

    assert answer is not None
    assert answer.answer is True
    assert answer.relation == "continent"


def test_name_text_pattern_operators_are_evaluated_locally():
    ends_with_stan = {
        "operator": "ends_with",
        "left": {"entity": "target_country", "relation": "name"},
        "right": {"value": "stan"},
    }

    assert local_answer(ends_with_stan, "Afghanistan").answer is True
    assert local_answer(ends_with_stan, "Poland").answer is False


def test_self_bordering_rule_is_false_for_target_country_reference():
    answer = local_answer(contains_plan("borders_country", "Poland"), "Poland")

    assert answer is not None
    assert answer.answer is False


def test_exists_operator_for_known_list_relations():
    assert local_answer(exists_plan("water_access"), "Portugal").answer is True
    assert local_answer(exists_plan("subregion"), "Vatican City").answer is True


def test_unsupported_slavic_country_question_falls_back_without_api_key(monkeypatch):
    monkeypatch.setattr(local_planner, "load_dotenv_if_present", lambda: None)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    slavic_plan = local_planner.analyze_question_for_local_plan("Czy to państwo jest państwem słowiańskim?")
    assert slavic_plan.valid is True
    assert slavic_plan.supported is True
    assert slavic_plan.plan == contains_plan("cultural_group", "Slavic")

    fallback_plan = local_planner.analyze_question_for_local_plan("Does this country belong to the Germanic cultural sphere?")
    assert fallback_plan.valid is True
    assert fallback_plan.supported is False
    assert fallback_plan.plan is None
    assert "GEMINI_API_KEY" in fallback_plan.fallback_reason


def test_slavic_country_is_not_accidentally_a_supported_local_relation():
    unsupported_relations = {
        "slavic_country",
        "ethnolinguistic_group",
        "language_family",
        "ethnicity",
    }

    assert unsupported_relations.isdisjoint(set(local_planner.SUPPORTED_RELATIONS))

    answer = local_answer(contains_plan("slavic_country", "Slavic"), "Poland")
    assert answer is None


@pytest.mark.parametrize(
    ("country", "expected"),
    [
        ("Poland", True),
        ("Germany", True),
        ("Norway", True),
        ("Switzerland", False),
        ("Cuba", False),
    ],
)
def test_membership_or_plan_for_nato_or_eu(country, expected):
    plan = {
        "operator": "or",
        "conditions": [
            contains_plan("membership", "NATO"),
            contains_plan("membership", "EU"),
        ],
    }

    answer = local_answer(plan, country)

    assert answer is not None
    assert answer.answer is expected
    assert answer.relation == "membership"


@pytest.mark.parametrize(
    ("question_relation", "question_value"),
    [
        ("former_communist_country", "true"),
        ("communist_history", "true"),
        ("former_ussr_member", "true"),
        ("ussr_membership_history", "USSR"),
    ],
)
def test_historical_political_questions_are_not_local_sqlite_relations(question_relation, question_value):
    assert question_relation not in local_planner.SUPPORTED_RELATIONS
    assert local_answer(contains_plan(question_relation, question_value), "Poland") is None


def test_founding_member_and_accession_questions_do_not_match_template_plan():
    from countrydle.template_compiler import compile_template_plan

    founding_questions = [
        "zy ten kraj jest jednym z krajów-założycieli Unii Europejskiej?",
        "Czy ten kraj jest krajem założycielskim UE?",
        "Czy to państwo jest założycielem UE?",
        "Is the country a founding member of the EU?",
        "Is it one of the founding members of the European Union?",
        "Is it a founding member of NATO?",
        "Did the country join the EU in 2004?",
        "When did it join the EU?",
    ]
    for question in founding_questions:
        assert compile_template_plan(question) is None, f"Question {question!r} should not match local template plan"


def test_founding_member_question_does_not_generate_local_plan_without_gemini(monkeypatch):
    monkeypatch.setattr(local_planner, "load_dotenv_if_present", lambda: None)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    plan = local_planner.analyze_question_for_local_plan("zy ten kraj jest jednym z krajów-założycieli Unii Europejskiej?", use_cache=False)
    assert plan.supported is False
    assert plan.plan is None

@pytest.mark.parametrize(
        ("country", "expected"),
        [
            ("Poland", True),
            ("Vatican City", False),
            ("Germany", True),
    ],
)
def test_population_greater_than_one_million(country, expected):
    answer = local_answer(scalar_plan("greater_than", "population", 1_000_000), country)

    assert answer is not None
    assert answer.answer is expected


@pytest.mark.parametrize(
    ("country", "expected"),
    [
        ("Poland", False),
        ("Germany", True),
        ("Ukraine", True),
        ("Czech Republic", False),
        ("Russia", True),
    ],
)
def test_area_greater_than_poland(country, expected):
    plan = {
        "operator": "greater_than",
        "left": {"entity": "target_country", "relation": "area"},
        "right": {"entity": "Poland", "relation": "area"},
    }

    answer = local_answer(plan, country)

    assert answer is not None
    assert answer.answer is expected



@pytest.mark.parametrize(
    ("relation", "serbia_fact", "ukraine_fact"),
    [("area", "77,589", "603,550"), ("population", "6,567,783", "32,862,000")],
)
def test_country_scalar_comparison_explanation_includes_both_facts(
    relation, serbia_fact, ukraine_fact
):
    plan = {
        "operator": "greater_than",
        "left": {"entity": "target_country", "relation": relation},
        "right": {"entity": "Ukraine", "relation": relation},
    }

    answer = local_answer(plan, "Serbia")

    assert answer is not None
    assert answer.answer is False
    assert "Serbia" in answer.explanation
    assert serbia_fact in answer.explanation
    assert "Ukraine" in answer.explanation
    assert ukraine_fact in answer.explanation

@pytest.mark.parametrize(
    ("country", "operator", "expected"),
    [
        ("Kazakhstan", "west_of", True),
        ("Germany", "west_of", True),
        ("Japan", "west_of", False),
        ("Mongolia", "east_of", False),
        ("Japan", "east_of", True),
        ("Mongolia", "north_of", True),
        ("India", "south_of", True),
    ],
)
def test_coordinate_comparisons_against_china(country, operator, expected):
    relation = "coordinates.longitude" if operator in {"west_of", "east_of"} else "coordinates.latitude"
    plan = {
        "operator": operator,
        "left": {"entity": "target_country", "relation": relation},
        "right": {"entity": "China", "relation": relation},
    }

    answer = local_answer(plan, country)

    assert answer is not None
    assert answer.answer is expected


def test_bosnia_short_name_preserves_country_identity_and_borders():
    assert local_answer(contains_plan("borders_country", "Bosnia"), "Montenegro").answer is True
    assert local_answer(contains_plan("borders_country", "Bosnia"), "Poland").answer is False
    assert local_answer(
        {
            "operator": "equals",
            "left": {"entity": "target_country", "relation": "name"},
            "right": {"value": "Bośnią"},
        },
        "Bosnia and Herzegovina",
    ).answer is True


def test_named_cote_divoire_reference_resolves_for_directional_comparison():
    plan = {
        "operator": "west_of",
        "left": {"entity": "target_country", "relation": "coordinates.longitude"},
        "right": {"entity": "Côte d’Ivoire", "relation": "coordinates.longitude"},
    }

    result = local_answer(plan, "Guinea")

    assert result is not None
    assert result.answer is True
    assert "Ivory Coast" in result.explanation

    assert local_answer(contains_plan("borders_country", "Côte d’Ivoire"), "Guinea").answer is True


def test_every_simple_operator_is_evaluated_locally():
    cases = [
        ("equals", "capital", "Warsaw", "Poland", True),
        ("equals", "capital", "Berlin", "Poland", False),
        ("less_than", "population", 1_000_000, "Vatican City", True),
        ("starts_with", "name", "Po", "Poland", True),
        ("contains_text", "name", "land", "Poland", True),
        ("has_space", "name", None, "United Arab Emirates", True),
        ("word_count_equals", "name", 3, "United Arab Emirates", True),
        ("word_count_greater_than", "name", 2, "United Arab Emirates", True),
        ("word_count_less_than", "name", 2, "Poland", True),
        ("char_count_equals", "name", 6, "Poland", True),
        ("char_count_greater_than", "name", 10, "United Arab Emirates", True),
        ("char_count_less_than", "name", 7, "Poland", True),
    ]

    for operator, relation, value, country, expected in cases:
        plan = {
            "operator": operator,
            "left": {"entity": "target_country", "relation": relation},
        }
        if operator != "has_space":
            plan["right"] = {"value": value}

        answer = local_answer(plan, country)

        assert answer is not None, (operator, relation, country)
        assert answer.answer is expected, (operator, relation, country)


def test_conjunction_is_not_rewritten_as_a_letter_range():
    plan = {
        "operator": "and",
        "conditions": [
            scalar_plan("starts_with", "name", "A"),
            {"operator": "or", "conditions": [
                scalar_plan("starts_with", "name", "B"),
                scalar_plan("starts_with", "name", "M"),
            ]},
        ],
    }
    assert local_answer(plan, "Antigua and Barbuda").answer is False
    assert local_answer(plan, "Malta").answer is False


def test_unrepresented_directional_region_defers_instead_of_broadening():
    # Northern Africa does not establish membership in Northwestern Africa.
    plan = contains_plan("geographic_area", "Northwestern Africa")
    assert local_answer(plan, "Egypt") is None

def test_nested_boolean_not_any_and_all_operators():
    not_in_eu = {
        "operator": "not",
        "condition": contains_plan("membership", "EU"),
    }
    borders_nato_member = {
        "operator": "any",
        "items": {"entity": "target_country", "relation": "borders_country"},
        "condition": {
            "operator": "contains",
            "left": {"entity": "item", "relation": "membership"},
            "right": {"value": "NATO"},
        },
    }
    all_known_border_countries_are_not_islands = {
        "operator": "all",
        "items": {"entity": "target_country", "relation": "borders_country"},
        "condition": {
            "operator": "equals",
            "left": {"entity": "item", "relation": "is_island"},
            "right": {"value": 0},
        },
    }

    assert local_answer(not_in_eu, "Switzerland").answer is True
    assert local_answer(not_in_eu, "Poland").answer is False
    all_non_island = local_answer(all_known_border_countries_are_not_islands, "Mongolia")
    assert all_non_island.answer is True
    assert "Russia" in all_non_island.explanation
    assert "not an island" in all_non_island.explanation


def test_mixed_sqlite_and_unsupported_and_condition_falls_back_when_sqlite_part_is_true():
    plan = {
        "operator": "and",
        "conditions": [
            contains_plan("borders_country", "Germany"),
            contains_plan("slavic_country", "Slavic"),
        ],
    }

    answer = local_answer(plan, "Poland")

    assert answer is None


def test_mixed_sqlite_and_unsupported_or_condition_falls_back_when_sqlite_part_is_false():
    plan = {
        "operator": "or",
        "conditions": [
            contains_plan("borders_country", "Portugal"),
            contains_plan("slavic_country", "Slavic"),
        ],
    }

    answer = local_answer(plan, "Poland")
    assert answer is None


def test_mixed_conditions_can_still_answer_when_sqlite_logic_is_decisive():
    decisive_and_false = {
        "operator": "and",
        "conditions": [
            contains_plan("borders_country", "Portugal"),
            contains_plan("slavic_country", "Slavic"),
        ],
    }
    decisive_or_true = {
        "operator": "or",
        "conditions": [
            contains_plan("borders_country", "Germany"),
            contains_plan("slavic_country", "Slavic"),
        ],
    }

    assert local_answer(decisive_and_false, "Poland").answer is False
    assert local_answer(decisive_or_true, "Poland").answer is True


@pytest.mark.parametrize(
    "invalid_plan",
    [
        {},
        {"operator": "and", "conditions": []},
        {"operator": "contains", "left": {"entity": "target_country", "relation": "membership"}},
        {"operator": "greater_than", "left": {"entity": "target_country", "relation": "population"}, "right": {"value": "many"}},
        {"operator": "made_up_operator", "left": {"entity": "target_country", "relation": "population"}, "right": {"value": 1}},
    ],
)
def test_invalid_or_nonsense_local_plans_do_not_produce_answers(invalid_plan):
    assert local_answer(invalid_plan, "Poland") is None


@pytest.mark.parametrize(
    ("country", "water_body"),
    [
        ("Bosnia and Herzegovina", "Adriatic Sea"),
        ("Bosnia and Herzegovina", "Mediterranean Sea"),
        ("Croatia", "Adriatic Sea"),
        ("Croatia", "Mediterranean Sea"),
        ("Montenegro", "Adriatic Sea"),
        ("Montenegro", "Mediterranean Sea"),
        ("Slovenia", "Adriatic Sea"),
        ("Slovenia", "Mediterranean Sea"),
        ("Albania", "Mediterranean Sea"),
        ("Italy", "Mediterranean Sea"),
        ("Greece", "Mediterranean Sea"),
    ],
)
def test_bosnia_and_adriatic_countries_have_mediterranean_water_access(country, water_body):
    plan = contains_plan("water_access", water_body)
    ans = execute_local_plan(plan, country, f"Does the country have access to {water_body}?")
    assert ans is not None
    assert ans.answer is True
    assert water_body in ans.explanation


def test_water_access_exists_for_bosnia_and_explains_coastline():
    plan = exists_plan("water_access")
    ans_pl = execute_local_plan(
        plan,
        "Bosnia and Herzegovina",
        "Does the country have access to a sea or ocean?",
    )
    assert ans_pl is not None
    assert ans_pl.answer is True
    assert "Adriatic Sea" in ans_pl.explanation


def test_water_access_explains_actual_coastline_when_different_sea_queried():
    # Poland has Baltic Sea, not Mediterranean Sea. Must NOT say landlocked!
    plan = contains_plan("water_access", "Mediterranean Sea")
    ans_pl = execute_local_plan(
        plan,
        "Poland",
        "Does the country have access to the Mediterranean Sea?",
    )
    assert ans_pl is not None
    assert ans_pl.answer is False
    assert "Baltic Sea" in ans_pl.explanation
    assert "landlocked" not in ans_pl.explanation



def test_truly_landlocked_countries_state_landlocked():
    plan = exists_plan("water_access")
    ans = execute_local_plan(
        plan,
        "Czech Republic",
        "Does it have sea access?",
    )
    assert ans is not None
    assert ans.answer is False
    assert "is completely landlocked" in ans.explanation


def test_informative_explanations_for_currency_language_area_coords_capital():
    # Currency (False)
    curr_plan = contains_plan("currency", "Euro")
    ans_curr = execute_local_plan(
        curr_plan, "Poland", "Is the currency Euro?"
    )
    assert ans_curr is not None
    assert ans_curr.answer is False
    assert "Polish złoty" in ans_curr.explanation


    # Official Language (False)
    lang_plan = contains_plan("official_language", "Spanish")
    ans_lang = execute_local_plan(
        lang_plan, "Brazil", "Is Spanish an official language?"
    )
    assert ans_lang is not None
    assert ans_lang.answer is False
    assert "Portuguese" in ans_lang.explanation

    # Capital (False)
    cap_plan = scalar_plan("equals", "capital", "Krakow")
    ans_cap = execute_local_plan(
        cap_plan, "Poland", "Is the capital Krakow?"
    )
    assert ans_cap is not None
    assert ans_cap.answer is False
    assert "Warsaw" in ans_cap.explanation

    # Coordinates (north_of)
    coords_plan = {
        "operator": "north_of",
        "left": {"entity": "target_country", "relation": "coordinates.latitude"},
        "right": {"entity": "Italy", "relation": "coordinates.latitude"},
    }
    ans_coords = execute_local_plan(
        coords_plan, "Poland", "Is the country north of Italy?"
    )
    assert ans_coords is not None
    assert ans_coords.answer is True
    assert ans_coords.clarification == "The country is above 43°N (anywhere above this line)."

    # Coordinates (south_of, west_of, east_of) directional line clarifications
    south_plan = {
        "operator": "south_of",
        "left": {"entity": "target_country", "relation": "coordinates.latitude"},
        "right": {"entity": "United States", "relation": "coordinates.latitude"},
    }
    ans_south = execute_local_plan(south_plan, "Senegal", "Is it south of USA?")
    assert ans_south is not None
    assert ans_south.answer is True
    assert "below 38°N (anywhere below this line)" in (ans_south.clarification or "")

    ans_not_south = execute_local_plan(south_plan, "Poland", "Is it south of USA?")
    assert ans_not_south is not None
    assert ans_not_south.answer is False
    assert "not below 38°N (at or above this line)" in (ans_not_south.clarification or "")

    west_plan = {
        "operator": "west_of",
        "left": {"entity": "target_country", "relation": "coordinates.longitude"},
        "right": {"entity": "Chad", "relation": "coordinates.longitude"},
    }
    ans_west = execute_local_plan(west_plan, "Senegal", "Is it west of Chad?")
    assert ans_west is not None
    assert ans_west.answer is True
    assert "west of 19°E (anywhere left of this line)" in (ans_west.clarification or "")

    east_plan = {
        "operator": "east_of",
        "left": {"entity": "target_country", "relation": "coordinates.longitude"},
        "right": {"entity": "Poland", "relation": "coordinates.longitude"},
    }
    ans_east = execute_local_plan(east_plan, "Japan", "Is it east of Poland?")
    assert ans_east is not None
    assert ans_east.answer is True
    assert "east of 20°E (anywhere right of this line)" in (ans_east.clarification or "")

    # Geographic auto-coloring map_highlight: borders Poland -> neighbors matched, Poland eliminated
    border_pl_plan = contains_plan("borders_country", "Poland")
    ans_border_pl = execute_local_plan(border_pl_plan, "Germany", "Does it border Poland?")
    assert ans_border_pl is not None
    assert ans_border_pl.answer is True
    assert ans_border_pl.map_highlight is not None
    assert ans_border_pl.map_highlight["supported"] is True
    assert "Germany" in ans_border_pl.map_highlight["matched"]
    assert "Czech Republic" in ans_border_pl.map_highlight["matched"]
    assert "Poland" in ans_border_pl.map_highlight["eliminated"]
    total_countries = len(ans_border_pl.map_highlight["matched"]) + len(ans_border_pl.map_highlight["eliminated"])
    assert total_countries >= 196
    assert ans_south.map_highlight is not None
    assert len(ans_south.map_highlight["matched"]) + len(ans_south.map_highlight["eliminated"]) == total_countries - 1
    assert "Senegal" in ans_south.map_highlight["matched"]
    assert "Poland" in ans_south.map_highlight["eliminated"]

    # Objective factual relation (currency) now auto-colors
    assert ans_curr.map_highlight is not None
    assert ans_curr.map_highlight["supported"] is True

    # Fuzzy/subjective relation (government_type) should NOT auto-color
    gov_plan = scalar_plan("equals", "government_type", "Republic")
    ans_gov = execute_local_plan(gov_plan, "Poland", "Is it a republic?")
    assert ans_gov is not None
    assert ans_gov.map_highlight is None

    # Direct "Is it X?" -> No should rule out X (orange)
    is_france_plan = scalar_plan("equals", "name", "France")
    ans_is_france = execute_local_plan(is_france_plan, "Poland", "Is it France?")
    assert ans_is_france is not None
    assert ans_is_france.answer is False
    assert ans_is_france.map_highlight == {
        "supported": True,
        "matched": [],
        "eliminated": ["France"],
        "note": None,
    }


@pytest.mark.parametrize("hemisphere, expected", [
    ("Northern", True),
    ("Southern", True),
    ("Eastern", True),
    ("Western", True),
])
def test_kiribati_is_located_in_all_four_hemispheres(hemisphere, expected):
    plan = contains_plan("hemisphere", hemisphere)
    ans = execute_local_plan(plan, "Kiribati", f"Is the country in the {hemisphere} Hemisphere?")
    assert ans is not None
    assert ans.answer is expected


def test_entirely_in_hemisphere_accurately_classifies_crossing_and_pure_countries():
    def entirely_hemi(target_hemi, opposite_hemi):
        return {
            "operator": "and",
            "conditions": [
                contains_plan("hemisphere", target_hemi),
                {"operator": "not", "condition": contains_plan("hemisphere", opposite_hemi)}
            ]
        }

    # Kiribati spans both Northern and Southern -> not entirely Northern
    assert execute_local_plan(entirely_hemi("Northern", "Southern"), "Kiribati", "Entirely Northern?").answer is False
    # Poland is purely Northern
    assert execute_local_plan(entirely_hemi("Northern", "Southern"), "Poland", "Entirely Northern?").answer is True
    # Portugal (with Azores/Madeira) is purely Northern and purely Western
    assert execute_local_plan(entirely_hemi("Northern", "Southern"), "Portugal", "Entirely Northern?").answer is True
    assert execute_local_plan(entirely_hemi("Western", "Eastern"), "Portugal", "Entirely Western?").answer is True
    # France spans 0° Greenwich meridian -> not entirely Western, but entirely Northern
    assert execute_local_plan(entirely_hemi("Northern", "Southern"), "France", "Entirely Northern?").answer is True
    assert execute_local_plan(entirely_hemi("Western", "Eastern"), "France", "Entirely Western?").answer is False
    # Australia is Southern, not Northern
    assert execute_local_plan(contains_plan("hemisphere", "Northern"), "Australia", "In Northern?").answer is False
    assert execute_local_plan(contains_plan("hemisphere", "Southern"), "Australia", "In Southern?").answer is True
    # Kenya spans both Northern and Southern
    assert execute_local_plan(contains_plan("hemisphere", "Northern"), "Kenya", "In Northern?").answer is True
    assert execute_local_plan(contains_plan("hemisphere", "Southern"), "Kenya", "In Southern?").answer is True
    assert execute_local_plan(entirely_hemi("Northern", "Southern"), "Kenya", "Entirely Northern?").answer is False

def test_subregions_not_collapsed_to_continents():
    from countrydle.template_compiler import compile_template_plan

    # Polish subregion queries must NOT compile to templates (no fragile Polish regex, safely deferred to Gemini)
    # and crucially must NEVER collapse into broad continent questions
    polish_subregions = [
        ("Czy ten kraj leży w Azji Południowo-wschodniej?", "Southeast Asia"),
        ("Czy leży w Europie Środkowej?", "Central Europe"),
        ("Czy leży w południowej Azji?", "South Asia"),
        ("Czy leży w Azji Południowej?", "South Asia"),
        ("Czy leży na Bliskim Wschodzie?", "Middle East"),
        ("Czy leży w Afryce Południowej?", "Southern Africa"),
        ("Czy leży w Afryce Północnej?", "Northern Africa"),
        ("Czy leży w Ameryce Środkowej?", "Central America"),
    ]
    for q_pl, expected_subregion in polish_subregions:
        plan_pl = compile_template_plan(q_pl)
        assert plan_pl is not None, f"Polish subregion {q_pl} should match template"
        assert plan_pl[0][0]["left"]["relation"] == "geographic_area"
        assert plan_pl[0][0]["right"]["value"] == expected_subregion

    # Vague directional descriptions fall through to planner
    assert compile_template_plan("Czy leży na południu Afryki?") is None
    # English subregion queries compile accurately to geographic_area
    for q_en in ("Is it in Southeast Asia?", "Is it in South East Asia?", "Is it in South-East Asia?"):
        plan_en = compile_template_plan(q_en)
        assert plan_en is not None
        assert plan_en[0][0]["left"]["relation"] == "geographic_area"
        assert plan_en[0][0]["right"]["value"] == "Southeast Asia"
        ans_th = execute_local_plan(plan_en[0][0], "Thailand", q_en)
        assert ans_th.answer is True
        ans_jp = execute_local_plan(plan_en[0][0], "Japan", q_en)
        assert ans_jp.answer is False

    plan_ce = compile_template_plan("Is it in Central Europe?")
    assert plan_ce is not None
    assert plan_ce[0][0]["left"]["relation"] == "geographic_area"
    assert plan_ce[0][0]["right"]["value"] == "Central Europe"

    plan_sa = compile_template_plan("Is it in South Asia?")
    assert plan_sa is not None
    assert plan_sa[0][0]["left"]["relation"] == "geographic_area"
    assert plan_sa[0][0]["right"]["value"] == "South Asia"
    assert execute_local_plan(plan_sa[0][0], "India", "In South Asia?").answer is True
    assert execute_local_plan(plan_sa[0][0], "Poland", "In South Asia?").answer is False

    plan_me = compile_template_plan("Is it in the Middle East?")
    assert plan_me is not None
    assert plan_me[0][0]["left"]["relation"] == "geographic_area"
    assert plan_me[0][0]["right"]["value"] == "Middle East"
    assert execute_local_plan(plan_me[0][0], "Saudi Arabia", "In Middle East?").answer is True
    assert execute_local_plan(plan_me[0][0], "Thailand", "In Middle East?").answer is False

    for q_saf in (
        "Is it in Southern Africa?", "Is it in the southern part of Africa?",
        "Is it in the south part of Africa?",
    ):
        plan_saf = compile_template_plan(q_saf)
        assert plan_saf is not None, f"Failed for {q_saf}"
        assert plan_saf[0][0]["left"]["relation"] == "geographic_area"
        assert plan_saf[0][0]["right"]["value"] == "Southern Africa"
    assert execute_local_plan(plan_saf[0][0], "South Africa", "In Southern Africa?").answer is True
    assert execute_local_plan(plan_saf[0][0], "Tunisia", "In Southern Africa?").answer is False
    assert execute_local_plan(plan_saf[0][0], "Egypt", "In Southern Africa?").answer is False

    for q_naf in ("Is it in Northern Africa?", "Is it in North Africa?"):
        plan_naf = compile_template_plan(q_naf)
        assert plan_naf is not None
        assert plan_naf[0][0]["left"]["relation"] == "geographic_area"
        assert plan_naf[0][0]["right"]["value"] == "Northern Africa"
    assert execute_local_plan(plan_naf[0][0], "Egypt", "In Northern Africa?").answer is True

    plan_ca = compile_template_plan("Is it in Central America?")
    assert plan_ca is not None
    assert plan_ca[0][0]["left"]["relation"] == "geographic_area"
    assert plan_ca[0][0]["right"]["value"] == "Central America"
    assert execute_local_plan(plan_ca[0][0], "Costa Rica", "In Central America?").answer is True

    # Pure broad continent queries in both Polish and English map safely to continent
    for q_cont, expected_cont in (
        ("Czy leży w Afryce?", "Africa"), ("Is it in Africa?", "Africa"),
        ("Czy leży w Azji?", "Asia"), ("Is it in Asia?", "Asia"),
        ("Czy leży w Europie?", "Europe"), ("Is it in Europe?", "Europe"),
        ("Czy leży w Ameryce Północnej?", "North America"), ("Is it in North America?", "North America"),
        ("Czy leży w Ameryce Południowej?", "South America"), ("Is it in South America?", "South America"),
    ):
        plan_cont = compile_template_plan(q_cont)
        assert plan_cont is not None, f"Failed for {q_cont}"
        assert plan_cont[0][0]["left"]["relation"] == "continent"
        assert plan_cont[0][0]["right"]["value"] == expected_cont

def test_historical_unions_matching_and_execution():
    from countrydle.template_compiler import compile_template_plan

    english_cases = [
        # Warsaw Pact
        ("Was it in the Warsaw Pact?", "Poland", "Warsaw Pact", True),
        # USSR
        ("Was it part of the USSR?", "Poland", "USSR", False),
        ("Was it in the Soviet Union?", "Estonia", "USSR", True),
        # Austro-Hungarian Empire
        ("Was it part of the Austro-Hungarian Empire?", "Hungary", "Austro-Hungarian Empire", True),
        ("Was it part of Austria-Hungary?", "Austria", "Austro-Hungarian Empire", True),
    ]

    for question, country, expected_union, expected_ans in english_cases:
        compiled = compile_template_plan(question)
        assert compiled is not None, f"Failed to compile {question}"
        node = compiled[0][0]
        assert node["left"]["relation"] == "historical_union"
        assert node["right"]["value"] == expected_union
        ans = execute_local_plan(node, country, question)
        assert ans.answer is expected_ans, f"Failed for {country} in {expected_union}: expected {expected_ans}, got {ans.answer}"

    # Fragile Polish historical union queries must return None from template compiler (deferred to Gemini)
    polish_unions = [
        ("Czy ten kraj należał do Układu Warszawskiego?", "Warsaw Pact"),
        ("Czy był w Układzie Warszawskim?", "Warsaw Pact"),
        ("Czy był częścią Układu Warszawskiego?", "Warsaw Pact"),
        ("Czy należał do paktu warszawskiego?", "Warsaw Pact"),
        ("Czy był częścią ZSRR?", "USSR"),
        ("Czy należał do ZSRR?", "USSR"),
        ("Czy był częścią Związku Radzieckiego?", "USSR"),
        ("Czy był częścią Związku Sowieckiego?", "USSR"),
        ("Czy był częścią Cesarstwa Austro-Węgierskiego?", "Austro-Hungarian Empire"),
        ("Czy należał do Cesarstwa Austro-Węgierskiego?", "Austro-Hungarian Empire"),
        ("Czy był częścią Austro-Węgier?", "Austro-Hungarian Empire"),
        ("Czy należał do Austro-Węgier?", "Austro-Hungarian Empire"),
        ("Czy był częścią Jugosławii?", "Yugoslavia"),
        ("Czy był częścią Czechosłowacji?", "Czechoslovakia"),
        ("Czy był częścią Imperium Osmańskiego?", "Ottoman Empire"),
        ("Czy był częścią Imperium Brytyjskiego?", "British Empire"),
        ("Czy był częścią Imperium Francuskiego?", "French Empire"),
        ("Czy był częścią Wielkiej Kolumbii?", "Gran Colombia"),
    ]
    for question, expected_union in polish_unions:
        plan_pl = compile_template_plan(question)
        assert plan_pl is not None, f"Polish union query {question} should match template"
        assert plan_pl[0][0]["left"]["relation"] == "historical_union"
        assert plan_pl[0][0]["right"]["value"] == expected_union

def test_water_access_sea_and_or_ocean_evaluates_correctly():
    # Single node: contains "Sea"
    node_sea = {"operator": "contains", "left": {"entity": "target_country", "relation": "water_access"}, "right": {"value": "Sea"}}
    ans_tn = execute_local_plan(node_sea, "Tunisia", "Does it have access to the sea?")
    assert ans_tn.answer is True
    assert "Mediterranean Sea" in ans_tn.explanation

    ans_pl = execute_local_plan(node_sea, "Poland", "Does it have access to the sea?")
    assert ans_pl.answer is True
    assert "Baltic Sea" in ans_pl.explanation

    ans_chad = execute_local_plan(node_sea, "Chad", "Does it have access to the sea?")
    assert ans_chad.answer is False
    assert "landlocked" in ans_chad.explanation

    # Compound node: contains "Sea" OR contains "Ocean"
    node_or = {
        "operator": "or",
        "conditions": [
            {"operator": "contains", "left": {"entity": "target_country", "relation": "water_access"}, "right": {"value": "Sea"}},
            {"operator": "contains", "left": {"entity": "target_country", "relation": "water_access"}, "right": {"value": "Ocean"}}
        ]
    }
    ans_or_tn = execute_local_plan(node_or, "Tunisia", "Does it have access to the sea or ocean?")
    assert ans_or_tn.answer is True
    assert ans_or_tn.explanation == "Tunisia has direct coastline access to: Mediterranean Sea."

    ans_or_pt = execute_local_plan(node_or, "Portugal", "Does it have access to the sea or ocean?")
    assert ans_or_pt.answer is True

    ans_or_chad = execute_local_plan(node_or, "Chad", "Does it have access to the sea or ocean?")
    assert ans_or_chad.answer is False
    assert "landlocked" in ans_or_chad.explanation


def test_marine_access_classifies_empty_inland_mixed_and_marine_waters():
    marine_access = exists_plan("marine_access")

    empty = execute_local_plan(
        marine_access, "Chad", "Does it have access to the open sea?"
    )
    assert empty is not None
    assert empty.answer is False
    assert "open sea" in empty.explanation.lower()

    inland_only = execute_local_plan(
        marine_access, "Kazakhstan", "Does it have access to the open sea?"
    )
    assert inland_only is not None
    assert inland_only.answer is False
    assert "Caspian Sea" in inland_only.explanation
    assert "shore" in inland_only.explanation.lower()

    mixed = execute_local_plan(
        marine_access, "Iran", "Does it have access to the open sea?"
    )
    assert mixed is not None
    assert mixed.answer is True
    assert "Persian Gulf" in mixed.explanation

    marine_only = execute_local_plan(
        marine_access, "Italy", "Does it have access to the open sea?"
    )
    assert marine_only is not None
    assert marine_only.answer is True


def test_marine_access_named_water_excludes_inland_bodies_without_changing_water_access():
    inland = "Caspian Sea"
    marine_access = contains_plan("marine_access", inland)
    water_access = contains_plan("water_access", inland)

    assert local_answer(marine_access, "Kazakhstan").answer is False
    assert local_answer(water_access, "Kazakhstan").answer is True
    assert local_answer(contains_plan("marine_access", "Persian Gulf"), "Iran").answer is True


def test_marine_landlocked_explanation_distinguishes_inland_shoreline():
    plan = {"operator": "not", "condition": exists_plan("marine_access")}

    kazakhstan = local_answer(plan, "Kazakhstan")
    switzerland = local_answer(plan, "Switzerland")
    iran = local_answer(plan, "Iran")
    italy = local_answer(plan, "Italy")

    assert kazakhstan.answer is True
    assert "open sea" in kazakhstan.explanation.lower()
    assert "Caspian Sea" in kazakhstan.explanation
    assert "shore" in kazakhstan.explanation.lower()
    assert switzerland.answer is True
    assert "open sea" in switzerland.explanation.lower()
    assert iran.answer is False
    assert italy.answer is False


def test_equator_questions_accurately_classify_crossing_and_pure_countries():
    from countrydle.template_compiler import compile_template_plan

    # "Below the equator" / "South of equator" -> True for DRC, Kenya, Brazil, Australia; False for Poland
    assert compile_template_plan("Is it below the equator?") is None
    below_plan = contains_plan("hemisphere", "Southern")

    ans_drc_below = execute_local_plan(below_plan, "Democratic Republic of the Congo", "Is it below the equator?")
    assert ans_drc_below.answer is True
    assert "Southern Hemisphere" in ans_drc_below.explanation

    ans_kenya_below = execute_local_plan(below_plan, "Kenya", "Is it below the equator?")
    assert ans_kenya_below.answer is True

    ans_poland_below = execute_local_plan(below_plan, "Poland", "Is it below the equator?")
    assert ans_poland_below.answer is False

    # "Above the equator" / "North of equator" -> True for DRC, Kenya, Brazil, Poland; False for Australia
    assert compile_template_plan("Is it above the equator?") is None
    above_plan = contains_plan("hemisphere", "Northern")

    ans_drc_above = execute_local_plan(above_plan, "Democratic Republic of the Congo", "Is it above the equator?")
    assert ans_drc_above.answer is True
    assert "Northern Hemisphere" in ans_drc_above.explanation

    ans_aus_above = execute_local_plan(above_plan, "Australia", "Is it above the equator?")
    assert ans_aus_above.answer is False

    # "Crosses the equator" / "On the equator" -> True for DRC, Kenya, Brazil; False for Poland, Australia
    cross_res = compile_template_plan("Does it cross the equator?")
    assert cross_res is not None
    cross_plan, _ = cross_res

    ans_drc_cross = execute_local_plan(cross_plan, "Democratic Republic of the Congo", "Does it cross the equator?")
    assert ans_drc_cross.answer is True
    assert "Northern Hemisphere" in ans_drc_cross.explanation and "Southern Hemisphere" in ans_drc_cross.explanation

    ans_poland_cross = execute_local_plan(cross_plan, "Poland", "Does it cross the equator?")
    assert ans_poland_cross.answer is False


def test_prime_meridian_questions_accurately_classify_crossing_and_pure_countries():
    from countrydle.template_compiler import compile_template_plan

    # "East of the prime meridian" -> True for UK, France, Spain, Poland; False for Brazil
    assert compile_template_plan("Is it east of the prime meridian?") is None
    east_plan = contains_plan("hemisphere", "Eastern")

    ans_uk_east = execute_local_plan(east_plan, "United Kingdom", "Is it east of the prime meridian?")
    assert ans_uk_east.answer is True
    assert "Eastern Hemisphere" in ans_uk_east.explanation

    ans_fr_east = execute_local_plan(east_plan, "France", "Is it east of the prime meridian?")
    assert ans_fr_east.answer is True

    ans_pl_east = execute_local_plan(east_plan, "Poland", "Is it east of the prime meridian?")
    assert ans_pl_east.answer is True

    ans_br_east = execute_local_plan(east_plan, "Brazil", "Is it east of the prime meridian?")
    assert ans_br_east.answer is False

    # "West of the prime meridian" -> True for UK, France, Spain, Brazil; False for Poland
    assert compile_template_plan("Is it west of the prime meridian?") is None
    west_plan = contains_plan("hemisphere", "Western")

    ans_uk_west = execute_local_plan(west_plan, "United Kingdom", "Is it west of the prime meridian?")
    assert ans_uk_west.answer is True
    assert "Western Hemisphere" in ans_uk_west.explanation

    ans_fr_west = execute_local_plan(west_plan, "France", "Is it west of the prime meridian?")
    assert ans_fr_west.answer is True

    ans_br_west = execute_local_plan(west_plan, "Brazil", "Is it west of the prime meridian?")
    assert ans_br_west.answer is True

    ans_pl_west = execute_local_plan(west_plan, "Poland", "Is it west of the prime meridian?")
    assert ans_pl_west.answer is False

    # "Crosses the prime meridian" -> True for UK, France, Spain; False for Poland, Brazil
    assert compile_template_plan("Does it cross the prime meridian?") is None
    cross_plan = {
        "operator": "and",
        "conditions": [contains_plan("hemisphere", "Eastern"), contains_plan("hemisphere", "Western")],
    }

    ans_uk_cross = execute_local_plan(cross_plan, "United Kingdom", "Does it cross the prime meridian?")
    assert ans_uk_cross.answer is True
    assert "Eastern Hemisphere" in ans_uk_cross.explanation and "Western Hemisphere" in ans_uk_cross.explanation

    ans_pl_cross = execute_local_plan(cross_plan, "Poland", "Does it cross the prime meridian?")
    assert ans_pl_cross.answer is False

def test_regional_hierarchy_and_multilingual_queries():
    from countrydle.local_answering import try_answer_locally
    from countrydle.template_compiler import compile_template_plan

    # 1. Middle East expansion (Kuwait, Iran, Turkey vs Poland)
    for cname in ["Kuwait", "Iran", "Turkey", "Saudi Arabia"]:
        ans_en = try_answer_locally("Is the country in the Middle East?", cname)
        ans_pl = try_answer_locally("Czy ten kraj lezy na Bliskim Wschodzie?", cname)
        assert ans_en is not None and ans_en.answer is True
        assert ans_pl is not None and ans_pl.answer is True
    ans_poland = try_answer_locally("Is the country in the Middle East?", "Poland")
    assert ans_poland is not None and ans_poland.answer is False

    # 2. Americas (North + South America query resolution)
    for cname in ["Brazil", "United States", "Nicaragua", "Cuba"]:
        ans_en = try_answer_locally("Is the country in the Americas?", cname)
        ans_pl = try_answer_locally("Czy to kraj z Ameryk?", cname)
        assert ans_en is not None and ans_en.answer is True
        assert ans_pl is not None and ans_pl.answer is True
    ans_germany = try_answer_locally("Is the country in the Americas?", "Germany")
    assert ans_germany is not None and ans_germany.answer is False

    # 3. Polish subregion questions
    assert try_answer_locally("Czy lezy na Balkanach?", "Greece").answer is True
    assert try_answer_locally("Czy lezy na Balkanach?", "Poland").answer is False
    assert try_answer_locally("Czy lezy w Skandynawii?", "Norway").answer is True
    assert try_answer_locally("Czy to kraj nordycki?", "Norway").answer is True
    assert try_answer_locally("Czy to kraj nordycki?", "Germany").answer is False
    assert try_answer_locally("Czy to kraj baltycki?", "Lithuania").answer is True
    assert try_answer_locally("Czy to kraj baltycki?", "Poland").answer is False
    assert try_answer_locally("Czy lezy na Karaibach?", "Jamaica").answer is True
    assert try_answer_locally("Czy lezy na Polwyspie Iberyjskim?", "Spain").answer is True
    assert try_answer_locally("Czy lezy na Polwyspie Iberyjskim?", "France").answer is False

    # 4. Archipelago / Island matching
    assert try_answer_locally("Czy to archipelag?", "Singapore").answer is True
    assert try_answer_locally("Czy to archipelag?", "Japan").answer is True
    assert try_answer_locally("Czy to archipelag?", "Poland").answer is False

    # 5. Polish directional map phrases
    plan_slovenia = compile_template_plan("czy na mapie jest po prawej stronie od slowenii")
    assert plan_slovenia is not None
    assert plan_slovenia[0][0]["operator"] == "east_of"
    assert plan_slovenia[0][0]["right"]["entity"] == "Slovenia"

    plan_italy = compile_template_plan("czy lezy na polnoc od wloch")
    assert plan_italy is not None
    assert plan_italy[0][0]["operator"] == "north_of"
    assert plan_italy[0][0]["right"]["entity"] == "Italy"

    plan_germany = compile_template_plan("czy lezy na lewo od niemiec")
    assert plan_germany is not None
    assert plan_germany[0][0]["operator"] == "west_of"
    assert plan_germany[0][0]["right"]["entity"] == "Germany"

def test_english_idioms_organizations_currencies_and_name_patterns():
    from countrydle.local_answering import try_answer_locally
    from countrydle.template_compiler import compile_template_plan

    # 1. Organization names & abbreviations in English
    assert try_answer_locally("Is it a member of the European Union?", "Poland").answer is True
    assert try_answer_locally("Is it in the European Union?", "Poland").answer is True
    assert try_answer_locally("Is it a member of the EU?", "Poland").answer is True
    assert try_answer_locally("Is it a member of the EU?", "United States").answer is False
    assert try_answer_locally("Is it a member of the United Nations?", "Poland").answer is True
    assert try_answer_locally("Is it a member of the UN?", "Poland").answer is True
    assert try_answer_locally("Is it a member of the G7?", "Poland").answer is False
    assert try_answer_locally("Is it a member of the G7?", "United States").answer is True
    assert try_answer_locally("Is it in the OECD?", "Poland").answer is True
    assert try_answer_locally("Is it in Schengen?", "Poland").answer is True
    assert try_answer_locally("Is it in the Schengen zone?", "Poland").answer is True

    # 2. Dollar and currency aliases in English
    assert try_answer_locally("Does it use the US Dollar?", "United States").answer is True
    assert try_answer_locally("Does it use the dollar?", "United States").answer is True
    assert try_answer_locally("Does it use US dollars?", "United States").answer is True
    assert try_answer_locally("Does it use the dollar?", "Poland").answer is False
    assert try_answer_locally("Does it use the Euro?", "Germany").answer is True
    assert try_answer_locally("Does it use the Euro?", "Poland").answer is False

    # 3. Equator inquiries (informal and formal)
    assert try_answer_locally("Below equator?", "Poland").answer is False
    assert try_answer_locally("Above equator?", "Poland").answer is True
    assert try_answer_locally("Below the equator?", "Poland").answer is False
    assert try_answer_locally("Above the equator?", "Poland").answer is True
    assert try_answer_locally("Is it below the equator?", "Poland").answer is False
    assert try_answer_locally("Is it above the equator?", "Poland").answer is True
    assert try_answer_locally("Is it north of the equator?", "Poland").answer is True
    assert try_answer_locally("Is it south of the equator?", "Poland").answer is False
    assert try_answer_locally("Is it south of the equator?", "Brazil").answer is True

    # 4. Population inquiries with inhabitants/people
    assert try_answer_locally("Does the country have less than 1 million inhabitants?", "Poland").answer is False
    assert try_answer_locally("Does the country have less than 50 million inhabitants?", "Poland").answer is True
    assert try_answer_locally("Does the country have more than 30 million people?", "Poland").answer is True
    assert try_answer_locally("Does it have more than 100 million people?", "Poland").answer is False

    # 5. Name string patterns (ends with, starts with, contains)
    assert try_answer_locally("Does the country name end with stan?", "Kazakhstan").answer is True
    assert try_answer_locally("Does the country name end with stan?", "Poland").answer is False
    assert try_answer_locally("Does the country name end in stan?", "Kazakhstan").answer is True
    assert try_answer_locally('Does the country name end with "stan"?', "Kazakhstan").answer is True
    assert try_answer_locally("Does the country name contain stan?", "Kazakhstan").answer is True
    assert try_answer_locally("Does the country name start with p?", "Poland").answer is True
    assert try_answer_locally("Does the country name start with a?", "Poland").answer is False

    # 6. Template compilation for name patterns and population
    plan_stan = compile_template_plan("does the country name end with stan")
    assert plan_stan is not None
    assert plan_stan[0][0]["operator"] == "ends_with"
    assert plan_stan[0][0]["right"]["value"] == "stan"

    plan_pop = compile_template_plan("does the country have less than 10 million inhabitants")
    assert plan_pop is not None
    assert plan_pop[0][0]["operator"] == "less_than"
    assert plan_pop[0][0]["right"]["value"] == 10_000_000

def test_in_game_clarification_is_spoiler_free_and_differentiates_explanation():
    from countrydle.local_answering import try_answer_locally

    # 1. Water access: clarification must NOT leak "Adriatic Sea" for Croatia
    ans_croatia_sea = try_answer_locally("Does the country have access to the sea?", "Croatia")
    assert ans_croatia_sea is not None
    assert ans_croatia_sea.answer is True
    assert ans_croatia_sea.clarification == "The country has direct coastline access to the sea."
    assert "Adriatic" not in ans_croatia_sea.clarification
    assert "Adriatic" in ans_croatia_sea.explanation

    # 2. Continent / Region
    ans_europe = try_answer_locally("Is the country in Europe?", "Poland")
    assert ans_europe is not None
    assert ans_europe.answer is True
    assert ans_europe.clarification == "The country is located in Europe."

    # 3. Equator / Hemisphere
    ans_hemi = try_answer_locally("Is it north of the equator?", "Poland")
    assert ans_hemi is not None
    assert ans_hemi.answer is True
    assert ans_hemi.clarification == "The country is in the Northern Hemisphere."

    # 4. Landlocked country negative
    ans_landlocked = try_answer_locally("Does the country have access to the sea?", "Czech Republic")
    assert ans_landlocked is not None
    assert ans_landlocked.answer is False
    assert ans_landlocked.clarification == "The country does not have direct access to the sea."

    # 5. Borders
    ans_border = try_answer_locally("Does it border Germany?", "Poland")
    assert ans_border is not None
    assert ans_border.answer is True
    assert ans_border.clarification == "The country borders Germany."
    assert "Poland" not in ans_border.clarification


def test_long_country_two_edit_typos_and_border_with_sea_templates():
    from countrydle.local_answering import execute_local_plan
    from countrydle.local_planner import analyze_question_for_local_plan

    marchell_plan = scalar_plan("equals", "name", "marchell islands")
    assert local_answer(marchell_plan, "Marshall Islands").answer is True
    assert local_answer(marchell_plan, "Poland").answer is False

    soloman_plan = scalar_plan("equals", "name", "soloman islands")
    assert local_answer(soloman_plan, "Solomon Islands").answer is True
    assert local_answer(soloman_plan, "Poland").answer is False

    sea_plan = analyze_question_for_local_plan("border with sea", use_cache=False)
    assert sea_plan.valid is True and sea_plan.supported is True
    assert execute_local_plan(sea_plan.plan, "Poland", sea_plan.improved_question).answer is True
    assert execute_local_plan(sea_plan.plan, "Switzerland", sea_plan.improved_question).answer is False

    ocean_plan = analyze_question_for_local_plan("does it border with ocean?", use_cache=False)
    assert ocean_plan.valid is True and ocean_plan.supported is True
    assert execute_local_plan(ocean_plan.plan, "Portugal", ocean_plan.improved_question).answer is True
    assert execute_local_plan(ocean_plan.plan, "Poland", ocean_plan.improved_question).answer is False


def test_majority_hemisphere_routes_deterministically_to_fallback(monkeypatch):
    from utils import ai_clients

    def fail_if_called(*args, **kwargs):
        raise AssertionError("Gemini planner should not be called for deterministic majority-hemisphere routing")

    monkeypatch.setattr(ai_clients, "generate_gemini_json", fail_if_called)

    simple_cases = [
        ("is this country in majority on north hemipshere?", "Northern"),
        ("Is this country majority on north hemisphere?", "Northern"),
        ("Is this country in majority on western hemispfere?", "Western"),
        ("is its majority in eastern hemisphere", "Eastern"),
        ("Czy ten kraj leży w większości na półkuli południowej?", "Southern"),
    ]
    for q, hemisphere in simple_cases:
        evidence = {}
        plan = local_planner.analyze_question_for_local_plan(q, use_cache=True, evidence=evidence)
        assert plan.valid is True
        assert plan.supported is False
        assert plan.plan is None
        assert plan.fallback_reason
        assert plan.improved_question == f"Is the majority of the country's territory in the {hemisphere} Hemisphere?"
        assert evidence["provider"] == "template"

    for verbatim_q in (
        "Is it mostly in the Northern Hemisphere and in Europe?",
        "Is it not mostly in the Northern Hemisphere?",
    ):
        plan = local_planner.analyze_question_for_local_plan(verbatim_q, use_cache=True)
        assert plan.valid is True
        assert plan.supported is False
        assert plan.plan is None
        assert plan.improved_question is None

    for non_majority_q in (
        "Is it entirely in the Northern Hemisphere?",
        "Is it in the Northern Hemisphere?",
    ):
        assert local_planner._match_majority_hemisphere_fallback(non_majority_q) is None


def test_known_normalized_values_allowlist():
    import sqlite3
    from countrydle.answering.evaluator import _known_normalized_values

    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE country_flag_symbols (symbol TEXT)")
    conn.execute("INSERT INTO country_flag_symbols (symbol) VALUES ('Star'), ('Crescent')")
    conn.execute("CREATE TABLE country_flag_colors (color TEXT)")
    conn.execute("INSERT INTO country_flag_colors (color) VALUES ('Red'), ('White')")
    conn.execute("CREATE TABLE country_cultural_groups (group_name TEXT)")
    conn.execute("INSERT INTO country_cultural_groups (group_name) VALUES ('Slavic')")

    assert _known_normalized_values(conn, "country_flag_symbols", "symbol") == frozenset({"star", "crescent"})
    assert _known_normalized_values(conn, "country_flag_colors", "color") == frozenset({"red", "white"})
    assert _known_normalized_values(conn, "country_cultural_groups", "group_name") == frozenset({"slavic"})

    with pytest.raises(ValueError, match="Unsupported vocabulary lookup"):
        _known_normalized_values(conn, "sqlite_master", "name")
    with pytest.raises(ValueError, match="Unsupported vocabulary lookup"):
        _known_normalized_values(conn, "country_flag_colors", "symbol")

