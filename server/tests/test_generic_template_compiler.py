import time
import pytest

from generic_template_compiler import (
    compile_generic_template_plan,
    check_generic_open_ended_question,
)
from powiatdle.utils import LOCAL_CONFIG as POW_CONFIG
from wojewodztwodle.utils import LOCAL_CONFIG as WOJ_CONFIG
from us_statedle.utils import LOCAL_CONFIG as US_CONFIG
from local_kb_question import analyze_question


def test_powiatdle_templates_match_and_execute_fast():
    cases = [
        ("czy jest to miasto na prawach powiatu?", "is_city_county", 1),
        ("czy to powiat ziemski", "is_city_county", 0),
        ("mazowieckie?", "voivodeship", "Mazowieckie"),
        ("wielkopolskie", "voivodeship", "Wielkopolskie"),
        ("czy graniczy z pomorskim?", "borders_voivodeship", "Pomorskie"),
        ("czy ten powiat ma dostęp do morza?", "water_access", None),
        ("czy przez powiat płynie Wisła?", "major_rivers", "Wisła"),
        ("czy powiat graniczy z Niemcami?", "borders_country", "Niemcy"),
        ("czy tablice mają 2 litery?", "registration_plates", 2),
        ("czy tablice mają 3 litery?", "registration_plates", 3),
    ]

    for question, expected_relation, expected_value in cases:
        t0 = time.perf_counter()
        res = compile_generic_template_plan(question, "powiatdle")
        duration_ms = (time.perf_counter() - t0) * 1000

        assert res is not None, f"Expected template match for {question!r}"
        assert duration_ms < 5.0, f"Template match took {duration_ms:.2f}ms (> 5ms) for {question!r}"

        ast, improved = res
        op = ast.get("operator")
        if expected_relation == "water_access":
            assert op == "exists"
            assert ast["left"]["relation"] == "water_access"
        elif expected_relation == "is_city_county":
            assert op == "equals"
            assert ast["right"]["value"] == expected_value
        elif expected_relation == "registration_plates":
            assert op == "char_count_equals"
            assert ast["right"]["value"] == expected_value
        elif expected_relation == "borders_country":
            assert op == "contains_exact"
            assert ast["right"]["value"] == expected_value
        elif expected_relation in ("voivodeship", "borders_voivodeship"):
            assert ast["right"]["value"] == expected_value


def test_wojewodztwodle_templates_match_and_execute_fast():
    cases = [
        ("czy to województwo graniczy z Niemcami?", "borders_country", "Niemcy"),
        ("czy graniczy z czechami", "borders_country", "Czechy"),
        ("czy to województwo ma dostęp do morza?", "is_coastal", True),
        ("czy graniczy z województwem wielkopolskim", "borders_voivodeship", "Wielkopolskie"),
        ("czy płynie przez nie Odra?", "major_rivers", "Odra"),
    ]

    for question, expected_relation, expected_value in cases:
        t0 = time.perf_counter()
        res = compile_generic_template_plan(question, "wojewodztwodle")
        duration_ms = (time.perf_counter() - t0) * 1000

        assert res is not None, f"Expected template match for {question!r}"
        assert duration_ms < 5.0, f"Template match took {duration_ms:.2f}ms (> 5ms) for {question!r}"

        ast, improved = res
        assert ast.get("operator") in ("equals", "contains_exact", "contains_text")




def test_open_ended_rejection():
    assert check_generic_open_ended_question("jaka jest stolica?") is not None
    assert check_generic_open_ended_question("what is the capital?") is not None
    assert check_generic_open_ended_question("jaki to powiat?") is not None
    assert check_generic_open_ended_question("czy jest to miasto na prawach powiatu?") is None


def test_analyze_question_generates_valid_plan():
    plan = analyze_question("czy jest to miasto na prawach powiatu?", POW_CONFIG, use_cache=True)
    assert plan.valid is True
    assert plan.supported is True
    assert plan.plan == {"operator": "equals", "left": {"entity": "target_powiat", "relation": "is_city_county"}, "right": {"value": True}}

def test_washington_atlantic_access_is_false():
    """Verify Washington has Pacific access but NOT Atlantic Ocean access (even with 'Antlantic' typo)."""
    from local_kb_question import execute_plan

    # 1. Antlantic typo
    plan_typo = analyze_question("Does it have access to Antlantic Ocean?", US_CONFIG, use_cache=False)
    assert plan_typo.valid is True
    ans_wa_typo = execute_plan(US_CONFIG, "Washington", plan_typo)
    assert ans_wa_typo.answer is False
    assert "Atlantic Ocean" in ans_wa_typo.question

    ans_me_typo = execute_plan(US_CONFIG, "Maine", plan_typo)
    assert ans_me_typo.answer is True

    # 2. Standard Atlantic
    plan_clean = analyze_question("Does it have access to Atlantic Ocean?", US_CONFIG, use_cache=False)
    ans_wa_clean = execute_plan(US_CONFIG, "Washington", plan_clean)
    assert ans_wa_clean.answer is False

    # 3. Pacific access is True for Washington
    plan_pac = analyze_question("Does it have access to Pacific Ocean?", US_CONFIG, use_cache=False)
    ans_wa_pac = execute_plan(US_CONFIG, "Washington", plan_pac)
    assert ans_wa_pac.answer is True


def test_powiatdle_rejects_city_conflation_and_complex_queries():
    adversarial_queries = [
        ("Czy to Warszawa?", "powiatdle"),
        ("Czy graniczy z Warszawą?", "powiatdle"),
        ("Czy graniczy z Krakowem?", "powiatdle"),
        ("Czy stolicą jest Kraków?", "powiatdle"),
        ("Czy ma większą powierzchnię niż powiat w mazowieckim?", "powiatdle"),
        ("Czy graniczy z powiatem, przez który płynie Wisła?", "powiatdle"),
        ("Czy graniczy z województwem, które graniczy z Niemcami?", "powiatdle"),
        ("Czy to Warszawa?", "wojewodztwodle"),
        ("Czy graniczy z Warszawą?", "wojewodztwodle"),
    ]
    for question, mode in adversarial_queries:
        res = compile_generic_template_plan(question, mode)
        assert res is None, f"Expected None for {question!r} in mode {mode}, got {res}"


def test_english_powiatdle_and_wojewodztwodle_templates():
    # Powiatdle English
    res = compile_generic_template_plan("is it a city county?", "powiatdle")
    assert res is not None and res[0]["right"]["value"] == 1
    res = compile_generic_template_plan("is it a land county?", "powiatdle")
    assert res is not None and res[0]["right"]["value"] == 0
    res = compile_generic_template_plan("does it have 2-letter plates?", "powiatdle")
    assert res is not None and res[0]["right"]["value"] == 2
    res = compile_generic_template_plan("does it border Germany?", "powiatdle")
    assert res is not None and res[0]["right"]["value"] == "Niemcy"

    # Województwodle English
    res = compile_generic_template_plan("does it border Germany?", "wojewodztwodle")
    assert res is not None and res[0]["right"]["value"] == "Niemcy"
    res = compile_generic_template_plan("is it coastal?", "wojewodztwodle")
    assert res is not None and res[0]["right"]["value"] is True
    res = compile_generic_template_plan("does the Vistula river flow through it?", "wojewodztwodle")
    assert res is not None and res[0]["right"]["value"] == "Wisła"


@pytest.mark.parametrize("question", [
    "czy jest to miasto na prawach powiatu?",
    "is it a city county?",
])
def test_city_county_wording_is_english_for_both_input_languages(question):
    ast, improved = compile_generic_template_plan(question, "powiatdle")
    assert ast["operator"] == "equals"
    assert ast["left"] == {"entity": "target_powiat", "relation": "is_city_county"}
    assert ast["right"]["value"] == 1
    assert "city county" in improved.lower()
    assert improved.rstrip().endswith("?")


@pytest.mark.parametrize("question", [
    "czy to województwo graniczy z Niemcami?",
    "does it border Germany?",
])
def test_voivodeship_border_wording_is_english_for_both_input_languages(question):
    ast, improved = compile_generic_template_plan(question, "wojewodztwodle")
    assert ast["left"]["relation"] == "borders_country"
    assert ast["right"]["value"] == "Niemcy"
    assert "border" in improved.lower()
    assert "Germany" in improved


@pytest.mark.parametrize("question", ["jaka jest stolica?", "what is the capital?"])
def test_open_ended_clarification_is_english_for_both_input_languages(question):
    clarification = check_generic_open_ended_question(question)
    assert clarification is not None
    assert "yes/no" in clarification.lower()
    assert "question" in clarification.lower()


def test_generic_templates_cover_recent_rejected_phrasings():
    from countydle.utils import LOCAL_CONFIG as COUNTY_CONFIG
    from local_kb_question import execute_plan

    assert compile_generic_template_plan("Is it in the West?", "us_statedle") is None

    for q, entity, exp in [
        ("on the four corners", "New Mexico", True),
        ("new mexico", "New Mexico", True),
        ("nowy jork", "New York", True),
        ("is the state in the west", "California", True),
        ("is the state in the west mid", "Ohio", True),
    ]:
        plan = analyze_question(q, US_CONFIG, use_cache=False)
        assert plan.valid is True and plan.supported is True
        assert execute_plan(US_CONFIG, entity, plan).answer is exp

    for q, entity, exp in [
        ("pomorskie", "Pomorskie", True),
        ("pomorski", "Pomorskie", True),
        ("to podkarpackie", "Podkarpackie", True),
        ("in the north-western part of poland", "Zachodniopomorskie", True),
        ("in the middle part of poland", "Mazowieckie", True),
        ("is my country in southern poland", "Małopolskie", True),
        ("czy lezy na zachodzie", "Lubuskie", True),
    ]:
        plan = analyze_question(q, WOJ_CONFIG, use_cache=False)
        assert plan.valid is True and plan.supported is True
        assert execute_plan(WOJ_CONFIG, entity, plan).answer is exp

    for q, entity, exp in [
        ("czy jest na poludniu polski", "Powiat tczewski", False),
        ("czy ten powiat jest na poludniu polski", "Powiat tarnowski", True),
        ("is it in the southern poland", "Powiat tarnowski", True),
        ("is it in the north part of poland", "Powiat gdański", True),
    ]:
        plan = analyze_question(q, POW_CONFIG, use_cache=False)
        assert plan.valid is True and plan.supported is True
        assert execute_plan(POW_CONFIG, entity, plan).answer is exp

    for q, entity, exp in [
        ("is the area south england", "Kent", True),
        ("is it northern", "Lancashire", True),
        ("w polnocnej angli", "Cumbria", True),
        ("is this country located in central england", "Warwickshire", True),
        ("does the area end in shire", "Oxfordshire", True),
        ("south yorkshire", "South Yorkshire", True),
        ("essex", "Essex", True),
    ]:
        plan = analyze_question(q, COUNTY_CONFIG, use_cache=False)
        assert plan.valid is True and plan.supported is True
        assert execute_plan(COUNTY_CONFIG, entity, plan).answer is exp
