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
