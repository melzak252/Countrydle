"""Guess limits and guest sync must hold against real concurrent PostgreSQL transactions."""
import asyncio
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

import db.models as models
from db.models.guest_participation import GuestParticipation
from game_logic import GameConfig, calculate_flagdle_points, calculate_points
from tests.test_guest_participation import participation_db  # noqa: F401
from tests.test_guest_participation_routes import solo_client  # noqa: F401

pytestmark = [pytest.mark.real_database, pytest.mark.anyio]

# route, model prefix, target ID field, right name, wrong name, guess limit, question limit
MODES = [
    ("countrydle", "Countrydle", "country_id", "Poland", "Germany", 3, 10),
    ("continental/europe", "Continental", "country_id", "Poland", "Germany", 3, 8),
    ("us_statedle", "USStatedle", "us_state_id", "Texas", "Alaska", 3, 8),
    ("powiatdle", "Powiatdle", "powiat_id", "warszawski", "krakowski", 3, 15),
    ("wojewodztwodle", "Wojewodztwodle", "wojewodztwo_id", "mazowieckie", "pomorskie", 2, 5),
    ("countydle", "Countydle", "county_id", "Kent", "Devon", 3, 8),
    ("flagdle", "Flagdle", "country_id", "Poland", "Germany", 12, 0),
]


@pytest.fixture(params=MODES, ids=lambda mode: mode[0])
def mode(request):
    route, prefix, field, right, wrong, limit, questions = request.param
    return SimpleNamespace(
        route=route, participation=route.replace("/", ":"), limit=limit, questions=questions, field=field,
        day=getattr(models, f"{prefix}Day"), state=getattr(models, f"{prefix}State"),
        guess=getattr(models, f"{prefix}Guess"),
        right={"guess": right, field: 1, "elapsed_seconds": 30},
        wrong={"guess": wrong, field: 2, "elapsed_seconds": 30},
    )


def sign_in():
    from app import app
    from users.utils import get_current_or_guest_user, get_current_user

    user = SimpleNamespace(id=1, username="first", email="first@example.com", verified=True)
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_current_or_guest_user] = lambda: user


def snapshot(mode, guesses, *, day=None, won=False):
    made = len(guesses)
    return {
        "date": str(day or date.today()), "questions": [], "guesses": guesses,
        "state": {
            "questions_asked": 0, "remaining_questions": mode.questions, "guesses_made": made,
            "remaining_guesses": mode.limit - made, "revealed_stage": 1,
            "won": won, "is_game_over": won or made == mode.limit,
        },
    }


async def test_guest_cannot_exceed_limit_by_dropping_mode_cookie(solo_client, participation_db, mode):
    await solo_client.get(f"/{mode.route}/state")
    for _ in range(mode.limit):
        accepted = await solo_client.post(f"/{mode.route}/guess", json=mode.wrong)
        assert accepted.status_code == 200, accepted.text
        for name in [name for name in solo_client.cookies if name != "guest_identity"]:
            solo_client.cookies.delete(name)
    rejected = await solo_client.post(f"/{mode.route}/guess", json=mode.right)
    assert rejected.status_code == 400
    async with participation_db() as session:
        row = (await session.scalars(select(GuestParticipation))).one()
        assert (row.guesses_made, row.won) == (mode.limit, False)
        assert await session.scalar(select(func.count()).select_from(mode.guess)) == mode.limit


async def test_guest_cannot_guess_after_winning(solo_client, mode):
    won = await solo_client.post(f"/{mode.route}/guess", json=mode.right)
    assert won.status_code == 200 and won.json()["answer"] is True
    assert (await solo_client.post(f"/{mode.route}/guess", json=mode.wrong)).status_code == 400


@pytest.mark.parametrize("signed_in", [False, True], ids=["guest", "account"])
async def test_concurrent_guesses_cannot_share_the_last_slot(solo_client, participation_db, mode, signed_in):
    if signed_in:
        sign_in()
    await solo_client.get(f"/{mode.route}/state")
    for _ in range(mode.limit - 1):
        assert (await solo_client.post(f"/{mode.route}/guess", json=mode.wrong)).status_code == 200
    results = await asyncio.gather(*(
        solo_client.post(f"/{mode.route}/guess", json=mode.wrong) for _ in range(4)
    ))
    assert sorted(result.status_code for result in results) == [200, 400, 400, 400]
    async with participation_db() as session:
        assert await session.scalar(select(func.count()).select_from(mode.guess)) == mode.limit
        if signed_in:
            state = (await session.scalars(select(mode.state))).one()
            assert (state.guesses_made, state.remaining_guesses, state.is_game_over) == (mode.limit, 0, True)


async def test_concurrent_account_wins_score_once(solo_client, participation_db, mode):
    sign_in()
    await solo_client.get(f"/{mode.route}/state")
    results = await asyncio.gather(*(
        solo_client.post(f"/{mode.route}/guess", json=mode.right) for _ in range(4)
    ))
    assert sorted(result.status_code for result in results) == [200, 400, 400, 400]
    async with participation_db() as session:
        state = (await session.scalars(select(mode.state))).one()
        assert (state.guesses_made, state.won) == (1, True) and state.points > 0
        if mode.participation.split(":")[0] in {"countrydle", "continental"}:
            total = (await session.scalars(select(models.UserPoints))).one()
            assert (total.points, total.streak) == (state.points, 1)


@pytest.mark.parametrize("existing", [False, True], ids=["new-total", "existing-total"])
async def test_concurrent_wins_in_different_games_keep_both_scores(solo_client, participation_db, existing):
    if existing:
        async with participation_db() as session:
            session.add(models.UserPoints(user_id=1, points=100, streak=2))
            await session.commit()
    sign_in()
    routes = ("/countrydle", "/continental/europe")
    for route in routes:
        assert (await solo_client.get(f"{route}/state")).status_code == 200
    responses = await asyncio.gather(*(
        solo_client.post(f"{route}/guess", json={"guess": "Poland", "country_id": 1})
        for route in routes
    ))
    assert [response.status_code for response in responses] == [200, 200]
    async with participation_db() as session:
        scores = [
            await session.scalar(select(table.points).where(table.user_id == 1, table.won.is_(True)))
            for table in (models.CountrydleState, models.ContinentalState)
        ]
        assert all(score > 0 for score in scores)
        total = await session.get(models.UserPoints, 1)
        assert total.points == sum(scores) + (100 if existing else 0)
        assert total.streak == (4 if existing else 2)


async def test_sync_rejects_a_win_the_server_never_recorded(solo_client, participation_db, mode):
    yesterday = date.today() - timedelta(days=1)
    async with participation_db() as session:
        values = {"id": 2, "date": yesterday, mode.field: 1}
        if mode.participation.startswith("continental"):
            values["continent"] = models.ContinentCode.EUROPE
        session.add(mode.day(**values))
        await session.commit()
    await solo_client.get(f"/{mode.route}/state")
    sign_in()
    for day in (date.today(), yesterday):
        forged = await solo_client.post(f"/{mode.route}/sync", json=snapshot(mode, [mode.right], day=day, won=True))
        assert forged.status_code == 400, forged.text
    async with participation_db() as session:
        assert await session.scalar(select(func.count()).select_from(mode.guess)) == 0
        assert not any(state.won or state.points for state in (await session.scalars(select(mode.state))).all())


async def test_sync_does_not_reveal_future_targets(solo_client, participation_db, mode):
    tomorrow = datetime.now(UTC).date() + timedelta(days=1)
    async with participation_db() as session:
        values = {"id": 2, "date": tomorrow, mode.field: 1}
        if mode.participation.startswith("continental"):
            values["continent"] = models.ContinentCode.EUROPE
        session.add(mode.day(**values))
        await session.commit()
    sign_in()
    right = await solo_client.post(f"/{mode.route}/sync", json=snapshot(mode, [mode.right], day=tomorrow, won=True))
    wrong = await solo_client.post(f"/{mode.route}/sync", json=snapshot(mode, [mode.wrong], day=tomorrow, won=True))
    assert right.status_code == wrong.status_code == 404
    assert right.json() == wrong.json()


async def test_sync_imports_the_recorded_game_not_the_submitted_one(solo_client, participation_db, mode):
    await solo_client.get(f"/{mode.route}/state")
    for payload in (mode.wrong, mode.right):
        assert (await solo_client.post(f"/{mode.route}/guess", json=payload)).status_code == 200
    async with participation_db() as session:
        (await session.scalars(select(GuestParticipation))).one().questions_asked = 2
        await session.commit()
    sign_in()
    # Omitting moves or changing the displayed timer cannot increase the imported score.
    for elapsed in (1, 299):
        body = snapshot(mode, [{**mode.right, "elapsed_seconds": elapsed}], won=True)
        synced = await solo_client.post(f"/{mode.route}/sync", json=body)
        assert synced.status_code == 200, synced.text
    async with participation_db() as session:
        state = (await session.scalars(select(mode.state))).one()
        assert (state.questions_asked, state.guesses_made, state.won, state.is_game_over) == (2, 2, True, True)
        if mode.route == "flagdle":
            expected = calculate_flagdle_points(True, 2, streak=1)
        else:
            difficulty_bonus = {"us_statedle": 200, "powiatdle": 500, "countydle": 200}
            expected = calculate_points(GameConfig(mode.questions, mode.limit), True, 2, 2, streak=1)
            expected += difficulty_bonus.get(mode.route, 0)
        assert state.points == expected
        assert (await session.scalars(select(GuestParticipation))).one().user_id == 1
        if mode.participation.split(":")[0] in {"countrydle", "continental"}:
            total = (await session.scalars(select(models.UserPoints))).one()
            assert (total.points, total.streak) == (state.points, 1)
    assert (await solo_client.post(f"/{mode.route}/guess", json=mode.wrong)).status_code == 400


async def test_sync_rejects_upgrading_a_recorded_loss_to_a_win(solo_client, participation_db, mode):
    for _ in range(mode.limit):
        assert (await solo_client.post(f"/{mode.route}/guess", json=mode.wrong)).status_code == 200
    sign_in()
    await solo_client.post(f"/{mode.route}/sync", json=snapshot(mode, [mode.right], won=True))
    async with participation_db() as session:
        states = (await session.scalars(select(mode.state))).all()
        assert not any(state.won or state.points for state in states)


@pytest.mark.parametrize("signed_in", [False, True], ids=["guest", "account"])
@pytest.mark.parametrize("win", [False, True], ids=["exhausted", "won"])
async def test_continental_reveal_requires_finished_puzzle(solo_client, signed_in, win):
    if signed_in:
        sign_in()
    route = "/continental/europe"
    assert (await solo_client.get(f"{route}/reveal")).status_code == 400
    wrong = {"guess": "Germany", "country_id": 2}
    assert (await solo_client.post(f"{route}/guess", json=wrong)).status_code == 200
    assert (await solo_client.get(f"{route}/reveal")).status_code == 400
    final = {"guess": "Poland", "country_id": 1} if win else wrong
    for payload in ([final] if win else [wrong, final]):
        assert (await solo_client.post(f"{route}/guess", json=payload)).status_code == 200
    revealed = await solo_client.get(f"{route}/reveal")
    assert revealed.status_code == 200
    assert revealed.json()["name"] == "Poland"
    assert revealed.headers["cache-control"] == "private, no-store"


@pytest.mark.parametrize(("route", "guess", "guess_model", "state_model", "score_method"), [
    (
        "countrydle", {"guess": "Poland", "country_id": 1}, models.CountrydleGuess, models.CountrydleState,
        "db.repositories.user.UserRepository.update_points",
    ),
    (
        "countydle", {"guess": "Kent", "county_id": 1}, models.CountydleGuess, models.CountydleState,
        "db.repositories.countydle.CountydleStateRepository.calc_points",
    ),
], ids=["country", "regional"])
async def test_failed_scoring_leaves_no_partial_guess(
    solo_client, participation_db, monkeypatch, route, guess, guess_model, state_model, score_method,
):
    async def fail(*args, **kwargs):
        raise RuntimeError("scoring failed")

    sign_in()
    assert (await solo_client.get(f"/{route}/state")).status_code == 200
    with monkeypatch.context() as scoring_failure:
        scoring_failure.setattr(score_method, fail)
        failed = await solo_client.post(f"/{route}/guess", json=guess)
    assert failed.status_code == 500
    async with participation_db() as session:
        assert await session.scalar(select(func.count()).select_from(guess_model)) == 0
        state = (await session.scalars(select(state_model))).one()
        assert (state.guesses_made, state.won) == (0, False)

    retry = await solo_client.post(f"/{route}/guess", json=guess)
    assert retry.status_code == 200 and retry.json()["answer"] is True
