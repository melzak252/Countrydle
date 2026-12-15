import pytest
from datetime import date, timedelta
from unittest.mock import MagicMock, AsyncMock, patch

from countrydle.local_answering import DEFAULT_DB_PATH, execute_local_plan
from countrydle.local_planner import QuestionPlan
from db.models import Country, CountrydleDay, Wojewodztwo, WojewodztwodleDay
from db.repositories.countrydle import CountrydleRepository
from db.repositories.wojewodztwodle import WojewodztwodleDayRepository

requires_country_facts = pytest.mark.skipif(
    not DEFAULT_DB_PATH.exists(),
    reason="Countrydle local SQLite KB is missing",
)


@requires_country_facts
def test_flag_color_evaluation():
    p_red = {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "flag_color"},
        "right": {"value": "red"},
    }
    p_green = {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "flag_color"},
        "right": {"value": "green"},
    }

    # Poland has red, but not green
    assert execute_local_plan(p_red, "Poland", "Is there red on the flag?").answer is True
    assert execute_local_plan(p_green, "Poland", "Is there green on the flag?").answer is False

    # Brazil has green, but not red
    assert execute_local_plan(p_green, "Brazil", "Is there green on the flag?").answer is True
    assert execute_local_plan(p_red, "Brazil", "Is there red on the flag?").answer is False


@requires_country_facts
def test_flag_symbol_evaluation():
    p_star = {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "flag_symbol"},
        "right": {"value": "star"},
    }
    p_cross = {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "flag_symbol"},
        "right": {"value": "cross"},
    }

    # USA has stars
    assert execute_local_plan(p_star, "United States", "Does the flag have a star?").answer is True
    assert execute_local_plan(p_cross, "United States", "Does the flag have a cross?").answer is False

    # United Kingdom has cross
    assert execute_local_plan(p_cross, "United Kingdom", "Does the flag have a cross?").answer is True
    assert execute_local_plan(p_star, "United Kingdom", "Does the flag have a star?").answer is False


@requires_country_facts
def test_historical_unions_evaluation():
    p_ussr = {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "historical_union"},
        "right": {"value": "USSR"},
    }
    p_yugo = {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "historical_union"},
        "right": {"value": "Yugoslavia"},
    }

    # Russia was in USSR
    assert execute_local_plan(p_ussr, "Russia", "Was it part of USSR?").answer is True
    # Poland was not in USSR
    assert execute_local_plan(p_ussr, "Poland", "Was it part of USSR?").answer is False

    # Croatia was in Yugoslavia
    assert execute_local_plan(p_yugo, "Croatia", "Was it in Yugoslavia?").answer is True
    # Poland was not in Yugoslavia
    assert execute_local_plan(p_yugo, "Poland", "Was it in Yugoslavia?").answer is False


@pytest.mark.real_database
@pytest.mark.anyio
async def test_countrydle_cooldown_excludes_recent_entities():
    mock_session = AsyncMock()
    repo = CountrydleRepository(mock_session)

    # 3 countries exist: ID 1 (Poland), ID 2 (Germany), ID 3 (France)
    c1 = Country(id=1, name="Poland")
    c2 = Country(id=2, name="Germany")
    c3 = Country(id=3, name="France")

    with (
        patch(
            "db.repositories.country.CountryRepository.get_all_countries",
            new_callable=AsyncMock,
            return_value=[c1, c2, c3],
        ),
        patch.object(repo, "create_day_country", new_callable=AsyncMock) as mock_create,
    ):
        # Recent IDs: [1, 2] (Poland and Germany were chosen recently)
        mock_result = MagicMock()
        mock_result.scalars.return_value.all.return_value = [1, 2]
        mock_session.execute.return_value = mock_result

        await repo.generate_new_day_country(cooldown_days=2)

        # Must pick France (ID 3) since 1 and 2 are in cooldown!
        assert mock_create.call_count == 1
        chosen_country = mock_create.call_args[0][0]
        assert chosen_country.id == 3
        assert chosen_country.name == "France"


@requires_country_facts
def test_flag_symbol_union_jack_and_unknown_guard():
    for symbol in ("union_jack", "union jack"):
        p_uj = {
            "operator": "contains",
            "left": {"entity": "target_country", "relation": "flag_symbol"},
            "right": {"value": symbol},
        }
        for country in ("Fiji", "Australia", "New Zealand", "Tuvalu", "United Kingdom"):
            ans = execute_local_plan(p_uj, country, "Does the flag have a Union Jack?")
            assert ans is not None
            assert ans.answer is True
            assert "union jack" in ans.explanation.lower()
            assert ans.clarification == "The country's flag features union jack."

        for country in ("Poland", "Canada"):
            ans = execute_local_plan(p_uj, country, "Does the flag have a Union Jack?")
            assert ans is not None
            assert ans.answer is False
            assert "does not feature union jack" in ans.explanation.lower()
            assert ans.clarification == "The country's flag does not feature union jack."

    # Unlisted symbols must return None so the caller falls back to RAG instead of answering False
    for unsupported_symbol in ("maple leaf", "dragon", "ak-47", "crown"):
        p_unknown = {
            "operator": "contains",
            "left": {"entity": "target_country", "relation": "flag_symbol"},
            "right": {"value": unsupported_symbol},
        }
        assert execute_local_plan(p_unknown, "Canada", f"Does the flag have a {unsupported_symbol}?") is None
        assert execute_local_plan(p_unknown, "Bhutan", f"Does the flag have a {unsupported_symbol}?") is None


@requires_country_facts
def test_flag_color_unknown_guard_and_polish_aliases():
    for unsupported_color in ("purple", "brown", "gold"):
        p_unknown = {
            "operator": "contains",
            "left": {"entity": "target_country", "relation": "flag_color"},
            "right": {"value": unsupported_color},
        }
        assert execute_local_plan(p_unknown, "Dominica", f"Does the flag contain {unsupported_color}?") is None
        assert execute_local_plan(p_unknown, "Poland", f"Does the flag contain {unsupported_color}?") is None

    p_pl_crescent = {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "flag_symbol"},
        "right": {"value": "półksiężyc"},
    }
    assert execute_local_plan(p_pl_crescent, "Turkey", "Czy flaga ma półksiężyc?").answer is True
    assert execute_local_plan(p_pl_crescent, "Poland", "Czy flaga ma półksiężyc?").answer is False

    p_pl_red = {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "flag_color"},
        "right": {"value": "czerwony"},
    }
    assert execute_local_plan(p_pl_red, "Poland", "Czy flaga ma kolor czerwony?").answer is True
    assert execute_local_plan(p_pl_red, "Sweden", "Czy flaga ma kolor czerwony?").answer is False

    p_pl_uj = {
        "operator": "contains",
        "left": {"entity": "target_country", "relation": "flag_symbol"},
        "right": {"value": "flaga wielkiej brytanii"},
    }
    assert execute_local_plan(p_pl_uj, "Fiji", "Czy flaga ma flagę Wielkiej Brytanii?").answer is True
    assert execute_local_plan(p_pl_uj, "Poland", "Czy flaga ma flagę Wielkiej Brytanii?").answer is False


@requires_country_facts
def test_10d_audit_sqlite_fact_fixes():
    import sqlite3
    from countrydle.answering.db import find_country
    from countrydle.local_planner import analyze_question_for_local_plan

    # Moldova must not match Balkans or Southern Europe
    for reg in ("Balkans", "Southern Europe"):
        p_reg = {
            "operator": "contains",
            "left": {"entity": "target_country", "relation": "geographic_area"},
            "right": {"value": reg},
        }
        assert execute_local_plan(p_reg, "Moldova", f"Is it in {reg}?").answer is False

    # Mauritania in French Empire, Kuwait in British Empire
    p_fr = {"operator": "contains", "left": {"entity": "target_country", "relation": "historical_union"}, "right": {"value": "French Empire"}}
    assert execute_local_plan(p_fr, "Mauritania", "Was it colonized by France?").answer is True

    p_br = {"operator": "contains", "left": {"entity": "target_country", "relation": "historical_union"}, "right": {"value": "British Empire"}}
    assert execute_local_plan(p_br, "Kuwait", "Was it colonized by Britain?").answer is True

    # Fiji flag includes yellow
    p_yel = {"operator": "contains", "left": {"entity": "target_country", "relation": "flag_color"}, "right": {"value": "yellow"}}
    assert execute_local_plan(p_yel, "Fiji", "Does the flag contain yellow?").answer is True

    # Denmark relative coordinates vs Lithuania and Germany
    p_north_lt = {"operator": "north_of", "left": {"entity": "target_country", "relation": "coordinates.latitude"}, "right": {"entity": "Lithuania", "relation": "coordinates.latitude"}}
    assert execute_local_plan(p_north_lt, "Denmark", "Is it north of Lithuania?").answer is True

    p_west_de = {"operator": "west_of", "left": {"entity": "target_country", "relation": "coordinates.longitude"}, "right": {"entity": "Germany", "relation": "coordinates.longitude"}}
    assert execute_local_plan(p_west_de, "Denmark", "Is it west of Germany?").answer is True

    # Türkiye resolves to Turkey
    with sqlite3.connect(DEFAULT_DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        assert find_country(conn, "Türkiye")["app_country_name"] == "Turkey"
    plan_tr = analyze_question_for_local_plan("Türkiye")
    assert plan_tr.valid is True and plan_tr.supported is True
    assert execute_local_plan(plan_tr.plan, "Turkey", "Türkiye").answer is True


@requires_country_facts
def test_10d_audit_clarifications_explanations_and_sanitizer():
    from utils.explanation_sanitizer import sanitize_explanation_for_player

    # Quantified neighbor clarifications must preserve neighbor subject
    p_border_lang = {
        "operator": "any",
        "items": {"entity": "target_country", "relation": "borders_country"},
        "condition": {"operator": "contains", "left": {"entity": "item", "relation": "official_language"}, "right": {"value": "English"}},
    }
    ans_bl = execute_local_plan(p_border_lang, "Honduras", "Does it border a country whose official language is English?")
    assert ans_bl.answer is False
    assert ans_bl.clarification == "The country does not border any country where English is an official language."

    p_border_asia = {
        "operator": "any",
        "items": {"entity": "target_country", "relation": "borders_country"},
        "condition": {"operator": "contains", "left": {"entity": "item", "relation": "continent"}, "right": {"value": "Asia"}},
    }
    ans_ba = execute_local_plan(p_border_asia, "Iceland", "Does it border a country in Asia?")
    assert ans_ba.answer is False
    assert ans_ba.clarification == "The country does not border any country in Asia."

    # OR clarifications must not leak a single matching branch
    p_or_area_supported = {
        "operator": "or",
        "conditions": [
            {"operator": "contains", "left": {"entity": "target_country", "relation": "geographic_area"}, "right": {"value": "Oceania"}},
            {"operator": "contains", "left": {"entity": "target_country", "relation": "geographic_area"}, "right": {"value": "Europe"}},
        ],
    }
    ans_oas = execute_local_plan(p_or_area_supported, "Fiji", "Is it in Oceania or Europe?")
    assert ans_oas.answer is True
    assert ans_oas.clarification == "The country is located in Oceania or Europe."

    p_or_area = {
        "operator": "or",
        "conditions": [
            {"operator": "contains", "left": {"entity": "target_country", "relation": "geographic_area"}, "right": {"value": "Oceania"}},
            {"operator": "contains", "left": {"entity": "target_country", "relation": "geographic_area"}, "right": {"value": "Sub-Saharan Africa"}},
        ],
    }
    ans_oa = execute_local_plan(p_or_area, "Fiji", "Is the country located in Oceania or Sub-Saharan Africa?")
    assert ans_oa.answer is True
    assert ans_oa.clarification == "The country is located in Oceania or Sub-Saharan Africa."

    p_or_lang = {
        "operator": "or",
        "conditions": [
            {"operator": "contains", "left": {"entity": "target_country", "relation": "official_language"}, "right": {"value": "French"}},
            {"operator": "contains", "left": {"entity": "target_country", "relation": "official_language"}, "right": {"value": "Spanish"}},
        ],
    }
    ans_ol = execute_local_plan(p_or_lang, "Honduras", "Is French or Spanish an official language?")
    assert ans_ol.answer is True
    assert ans_ol.clarification == "French or Spanish is an official/co-official language of the country."

    # AND hemisphere false clarification must say "not in both"
    p_ne = {
        "operator": "and",
        "conditions": [
            {"operator": "contains", "left": {"entity": "target_country", "relation": "hemisphere"}, "right": {"value": "Northern"}},
            {"operator": "contains", "left": {"entity": "target_country", "relation": "hemisphere"}, "right": {"value": "Eastern"}},
        ],
    }
    ans_ne = execute_local_plan(p_ne, "Botswana", "Is it in the northeastern hemisphere?")
    assert ans_ne.answer is False
    assert ans_ne.clarification == "The country is not in both the Northern Hemisphere and the Eastern Hemisphere."

    # Deduplicated vowel starts_with in both explanation and clarification
    p_vowels = {
        "operator": "or",
        "conditions": [
            {"operator": "starts_with", "left": {"entity": "target_country", "relation": "name"}, "right": {"value": v}}
            for v in ("a", "e", "i", "o", "u", "A", "E", "I", "O", "U")
        ],
    }
    ans_v = execute_local_plan(p_vowels, "Moldova", "Does it start with a vowel?")
    assert ans_v.answer is False
    assert ans_v.clarification == "The country name does not start with A, E, I, O, or U."
    assert ans_v.explanation.count("does not start with") == 5

    # Capital contains_text clarification
    p_cap = {"operator": "contains_text", "left": {"entity": "target_country", "relation": "capital"}, "right": {"value": "King"}}
    ans_cap = execute_local_plan(p_cap, "Honduras", "Does the capital name contain King?")
    assert ans_cap.answer is False
    assert ans_cap.clarification == "The capital name does not contain “King”."

    # Coordinate rounding in explanation (48.66666666 -> 48.67)
    p_south_sk = {"operator": "south_of", "left": {"entity": "target_country", "relation": "coordinates.latitude"}, "right": {"entity": "Slovakia", "relation": "coordinates.latitude"}}
    ans_sk = execute_local_plan(p_south_sk, "Moldova", "Is it south of Slovakia?")
    assert ans_sk.answer is True
    assert "48.67°N" in ans_sk.explanation

    # Sanitizer collapses duplicate articles around "the country"
    assert sanitize_explanation_for_player("Kingdom of the Netherlands", {"Netherlands"}, "the country") == "Kingdom of the country"
    assert sanitize_explanation_for_player("The country has an Iceland Crisis Response Unit.", {"Iceland"}, "the country") == "The country has the country Crisis Response Unit."
