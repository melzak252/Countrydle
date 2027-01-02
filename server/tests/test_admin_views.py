"""Automated tests for Admin Gameplay Sessions & AI Truthfulness Audit APIs."""
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any, Dict

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session

from app import app
from db import get_db
from db.base import Base
from db.models.blog import DailyBlogPost
import admin
from db.models import (
    AnswerReport,
    ContinentCode,
    ContinentalDay,
    ContinentalGuess,
    ContinentalQuestion,
    ContinentalState,
    Country,
    CountrydleDay,
    CountrydleGuess,
    CountrydleQuestion,
    CountrydleState,
    CountydleDay,
    CountydleGuess,
    CountydleQuestion,
    CountydleState,
    EnglishCounty,
    GuestParticipation,
    FlagdleDay,
    FlagdleGuess,
    FlagdleQuestion,
    FlagdleState,
    MapQuizDailySession,
    ModeResultRecord,
    Powiat,
    PowiatMapQuizSession,
    PowiatdleDay,
    PowiatdleGuess,
    PowiatdleQuestion,
    PowiatdleState,
    USState,
    USStatedleDay,
    USStatedleGuess,
    USStatedleQuestion,
    USStatedleState,
    User,
    Wojewodztwo,
    WojewodztwodleDay,
    WojewodztwodleGuess,
    WojewodztwodleQuestion,
    WojewodztwodleState,
)
from db.models.fallback_answer import FallbackAnswer, FallbackAnswerBlock
from db.models.heraldry_daily import HeraldryDailySession
from db.models.heraldry_quiz import QuizRun, QuizSolve
from db.repositories import fallback_answers
from users.utils import get_admin_user, get_current_user

pytestmark = pytest.mark.anyio


class AsyncSessionAdapter:
    def __init__(self, session: Session):
        self.session = session

    def get_bind(self):
        return self.session.get_bind()

    async def execute(self, statement):
        return self.session.execute(statement)

    async def get(self, model, key):
        return self.session.get(model, key)

    def add(self, instance):
        self.session.add(instance)

    def add_all(self, instances):
        self.session.add_all(instances)

    async def commit(self):
        self.session.commit()

    async def flush(self):
        self.session.flush()

    async def refresh(self, instance):
        self.session.refresh(instance)

    async def rollback(self):
        self.session.rollback()


@pytest.fixture
async def admin_fixture(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "admin-audit-secret-key")
    engine = create_engine("sqlite://")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")
        connection.create_function("timezone", 2, lambda zone, value: value)

    tables = [
        User.__table__,
        Country.__table__,
        CountrydleDay.__table__,
        CountrydleQuestion.__table__,
        CountrydleGuess.__table__,
        CountrydleState.__table__,
        EnglishCounty.__table__,
        CountydleDay.__table__,
        CountydleQuestion.__table__,
        CountydleGuess.__table__,
        CountydleState.__table__,
        Powiat.__table__,
        PowiatdleDay.__table__,
        PowiatdleQuestion.__table__,
        PowiatdleGuess.__table__,
        PowiatdleState.__table__,
        USState.__table__,
        USStatedleDay.__table__,
        USStatedleQuestion.__table__,
        USStatedleGuess.__table__,
        USStatedleState.__table__,
        Wojewodztwo.__table__,
        WojewodztwodleDay.__table__,
        WojewodztwodleQuestion.__table__,
        WojewodztwodleGuess.__table__,
        WojewodztwodleState.__table__,
        ContinentalDay.__table__,
        ContinentalQuestion.__table__,
        ContinentalGuess.__table__,
        ContinentalState.__table__,
        FlagdleDay.__table__,
        FlagdleGuess.__table__,
        FlagdleQuestion.__table__,
        FlagdleState.__table__,
        DailyBlogPost.__table__,
        GuestParticipation.__table__,
        AnswerReport.__table__,
        FallbackAnswer.__table__,
        FallbackAnswerBlock.__table__,
        HeraldryDailySession.__table__,
        QuizRun.__table__,
        QuizSolve.__table__,
        MapQuizDailySession.__table__,
        PowiatMapQuizSession.__table__,
        ModeResultRecord.__table__,
    ]
    Base.metadata.create_all(engine, tables=tables)

    test_date = date(2026, 9, 20)

    with Session(engine, expire_on_commit=False) as session:
        # Users
        admin_user = User(id=1, username="admin_alice", email="admin@example.com", is_admin=True)
        regular_user = User(id=2, username="player_bob", email="bob@example.com", is_admin=False)
        session.add_all([admin_user, regular_user])
        session.commit()

        # Seed target entities
        poland = Country(id=1, name="Poland", md_file="poland.md")
        krakowski = Powiat(id=1, nazwa="powiat krakowski")
        texas = USState(id=1, name="Texas", code="TX")
        malopolskie = Wojewodztwo(id=1, nazwa="małopolskie")
        france = Country(id=2, name="France", md_file="france.md")
        session.add_all([poland, krakowski, texas, malopolskie, france])
        session.commit()

        # Seed Days
        c_day = CountrydleDay(id=1, country_id=poland.id, date=test_date)
        p_day = PowiatdleDay(id=1, powiat_id=krakowski.id, date=test_date)
        us_day = USStatedleDay(id=1, us_state_id=texas.id, date=test_date)
        w_day = WojewodztwodleDay(id=1, wojewodztwo_id=malopolskie.id, date=test_date)
        cont_day = ContinentalDay(id=1, continent=ContinentCode.EUROPE, country_id=france.id, date=test_date)
        session.add_all([c_day, p_day, us_day, w_day, cont_day])
        session.commit()

        # Seed Questions
        # 1. Countrydle question - Local KB
        q1 = CountrydleQuestion(
            id=1,
            user_id=regular_user.id,
            day_id=c_day.id,
            original_question="Is it in Europe?",
            question="Is the country in Europe?",
            valid=True,
            answer=True,
            explanation="Poland is located in Central Europe.",
            clarification="The country is in Europe.",
            context="local_kb:continent",
            asked_at=datetime(2026, 9, 20, 10, 0, 0),
        )
        # 2. Countrydle question - Fallback LLM with context & Report
        q2 = CountrydleQuestion(
            id=2,
            user_id=None,
            guest_id="guest-uuid-1234",
            day_id=c_day.id,
            original_question="Did Poland win the 1974 World Cup?",
            question="Did Poland win the 1974 World Cup?",
            valid=True,
            answer=False,
            explanation="Poland took 3rd place in 1974, not 1st.",
            context="Poland national football team finished third in the 1974 FIFA World Cup.",
            asked_at=datetime(2026, 9, 20, 10, 2, 0),
        )
        # 3. Powiatdle question - Local KB
        q3 = PowiatdleQuestion(
            id=1,
            user_id=regular_user.id,
            day_id=p_day.id,
            original_question="Czy ma tablice KRA?",
            question="Czy ten powiat ma wyróżnik tablic KRA?",
            valid=True,
            answer=True,
            explanation="Powiat krakowski ma tablice rejestracyjne KRA.",
            context="local_kb:license_plate",
            asked_at=datetime(2026, 9, 20, 10, 5, 0),
        )
        # 4. US Statedle question - Invalid
        q4 = USStatedleQuestion(
            id=1,
            user_id=regular_user.id,
            day_id=us_day.id,
            original_question="What is the weather?",
            valid=False,
            answer=None,
            explanation="Please ask a yes/no question about geographical facts.",
            context="local_planner:invalid",
            asked_at=datetime(2026, 9, 20, 10, 8, 0),
        )
        # 5. Continental question - Local KB
        q5 = ContinentalQuestion(
            id=1,
            user_id=regular_user.id,
            day_id=cont_day.id,
            original_question="Does it border Spain?",
            valid=True,
            answer=True,
            explanation="France borders Spain along the Pyrenees.",
            context="local_kb:borders",
            asked_at=datetime(2026, 9, 20, 10, 10, 0),
        )
        session.add_all([q1, q2, q3, q4, q5])
        session.commit()

        # Seed AnswerReport on q2
        report = AnswerReport(
            id=1,
            mode="countrydle",
            question_id=q2.id,
            reporter_id=regular_user.id,
            comment="Wrong answer explanation",
            details={
                "target_name": "Poland",
                "original_question": q2.original_question,
                "context": q2.context,
            },
            created_at=datetime(2026, 9, 20, 10, 5, 0),
        )
        session.add(report)

        # Seed Guesses for session replay
        g1 = CountrydleGuess(
            id=1,
            user_id=regular_user.id,
            day_id=c_day.id,
            guess="Germany",
            answer=False,
            guessed_at=datetime(2026, 9, 20, 10, 1, 0),
        )
        g2 = CountrydleGuess(
            id=2,
            user_id=regular_user.id,
            day_id=c_day.id,
            guess="Poland",
            answer=True,
            guessed_at=datetime(2026, 9, 20, 10, 3, 0),
        )
        # Guest guess
        g3 = CountrydleGuess(
            id=3,
            user_id=None,
            guest_id="guest-uuid-1234",
            day_id=c_day.id,
            guess="Czech Republic",
            answer=False,
            guessed_at=datetime(2026, 9, 20, 10, 4, 0),
        )
        session.add_all([g1, g2, g3])

        # Seed Game State for regular user
        state = CountrydleState(
            id=1,
            user_id=regular_user.id,
            day_id=c_day.id,
            remaining_questions=9,
            remaining_guesses=1,
            questions_asked=1,
            guesses_made=2,
            is_game_over=True,
            won=True,
        )
        # Seed GuestParticipation
        gp = GuestParticipation(
            id=1,
            guest_id="guest-uuid-1234",
            mode="countrydle",
            day_id=c_day.id,
            questions_asked=1,
            guesses_made=1,
            won=False,
        )
        session.add_all([state, gp])

        # Seed fallback answer cache for q2
        identity = fallback_answers.make_identity(
            mode="countrydle",
            entity_id=poland.id,
            entity_name="Poland",
            original_question=q2.original_question,
            question=q2.question,
            context=q2.context,
            system_prompt="Rules",
            question_prompt="Data",
            model="gpt-4o-mini",
            game_date=test_date,
        )
        fb_answer = FallbackAnswer(
            key=identity.key,
            signature=identity.signature,
            game_date=test_date,
            answer=False,
            explanation="Poland took 3rd place in 1974.",
        )
        session.add(fb_answer)
        session.commit()

        adapter = AsyncSessionAdapter(session)

        async def get_test_db():
            yield adapter

        app.dependency_overrides[get_db] = get_test_db
        app.dependency_overrides[get_admin_user] = lambda: admin_user

        client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
        yield SimpleNamespace(
            client=client,
            session=adapter,
            admin=admin_user,
            user=regular_user,
            test_date=test_date,
            q2=q2,
            identity=identity,
        )

        app.dependency_overrides.clear()
    engine.dispose()


async def test_heraldry_admin_sessions_separate_symbol_modes_and_dates(admin_fixture):
    from admin.heraldry_sessions import query_heraldry_sessions, query_heraldry_stats

    day = admin_fixture.test_date
    start = datetime(2026, 9, 20, 12, tzinfo=timezone.utc)
    session = admin_fixture.session
    session.add_all([
        HeraldryDailySession(id="coat", date=day, guest_id="coat", symbol_mode="coat",
                             target_id=1, target_name="Coat target", guesses=[], started_at=start, completed_at=start, won=False),
        HeraldryDailySession(id="flag", date=day, guest_id="flag", symbol_mode="flag",
                             target_id=1, target_name="Flag target", guesses=[], started_at=start, completed_at=start, won=False),
        HeraldryDailySession(id="other", date=day - timedelta(days=1), guest_id="other", symbol_mode="flag",
                             target_id=1, target_name="Old target", guesses=[], started_at=start, completed_at=start, won=False),
        QuizRun(id="coat-quiz", guest_id="coat", symbol_mode="coat", started_at=start, finished_at=start, status="completed"),
        QuizRun(id="flag-quiz", guest_id="flag", symbol_mode="flag", started_at=start, finished_at=start, status="completed"),
        QuizRun(id="old-quiz", guest_id="other", symbol_mode="flag",
                started_at=start - timedelta(days=1), finished_at=start - timedelta(days=1), status="completed"),
    ])
    await session.flush()

    for mode, expected in (("heraldry", "coat"), ("county_flags", "flag"),
                           ("coats_quiz", "coat-quiz"), ("county_flags_quiz", "flag-quiz")):
        items, total = await query_heraldry_sessions(session, mode, day, None, None, 1, 20)
        assert total == 1
        assert items[0].session_id == expected
        stats = await query_heraldry_stats(session, mode, day)
        assert stats.total_players == 1
    assert (await query_heraldry_stats(session, "county_flags", day)).target_name == "Flag target"

    from db.repositories.participation import _participants

    for mode, identity in (("heraldry", "coat"), ("county_flags", "flag"),
                           ("coats_quiz", "coat"), ("county_flags_quiz", "flag")):
        participants = _participants(mode=mode)
        identities = (await session.execute(select(participants.c.identity))).scalars().all()
        assert f"guest:{identity}" in identities
        assert f"guest:{'flag' if identity == 'coat' else 'coat'}" not in identities
    participants = _participants(day, day, mode="county_flags")
    identities = (await session.execute(select(participants.c.identity))).scalars().all()
    assert identities == ["guest:flag"]


async def test_regional_admin_sessions_and_stats_keep_scopes_and_symbols_separate(admin_fixture, monkeypatch):
    import admin.heraldry_sessions as heraldry_admin

    day = admin_fixture.test_date
    start = datetime(2026, 9, 20, 12, tzinfo=timezone.utc)
    session = admin_fixture.session
    session.add_all([
        HeraldryDailySession(id="county", date=day, guest_id="county", entity_scope="county",
                             symbol_mode="coat", target_id=1, target_name="County", guesses=[],
                             started_at=start, completed_at=start, won=False),
        HeraldryDailySession(id="london-coat", date=day, guest_id="london-coat", entity_scope="london_boroughs",
                             symbol_mode="coat", target_id=1, target_name="London", guesses=[],
                             started_at=start, completed_at=start, won=False),
        HeraldryDailySession(id="london-flag", date=day, guest_id="london-flag", entity_scope="london_boroughs",
                             symbol_mode="flag", target_id=1, target_name="London flag", guesses=[],
                             started_at=start, completed_at=start, won=False),
        HeraldryDailySession(id="england-coat", date=day, guest_id="england", entity_scope="england_counties",
                             symbol_mode="coat", target_id=1, target_name="England", guesses=[],
                             started_at=start, completed_at=start, won=False),
        HeraldryDailySession(id="voivodeship-flag", date=day, guest_id="voivodeship", entity_scope="voivodeships",
                             symbol_mode="flag", target_id=1, target_name="Voivodeship", guesses=[],
                             started_at=start, completed_at=start, won=False),
        QuizRun(id="london-quiz", guest_id="quiz", entity_scope="london_boroughs",
                symbol_mode="flag", started_at=start, finished_at=start, status="given_up"),
        QuizRun(id="county-quiz", guest_id="county-quiz", entity_scope="county",
                symbol_mode="flag", started_at=start, finished_at=start, status="given_up"),
    ])
    await session.flush()
    session.add(QuizSolve(run_id="london-quiz", powiat_id=1, elapsed_seconds=12))
    await session.flush()
    monkeypatch.setattr(heraldry_admin, "load_regional_entities",
                        lambda scope: {1: {"name": "London borough"}})
    monkeypatch.setattr(heraldry_admin, "load_regional_catalog",
                        lambda scope, mode: {1: {}, 2: {}})

    for mode, expected, target in [
        ("heraldry", "county", "County"),
        ("regional_symbols:london_boroughs:coat", "london-coat", "London"),
        ("regional_symbols:london_boroughs:flag", "london-flag", "London flag"),
        ("regional_symbols:england_counties:coat", "england-coat", "England"),
        ("regional_symbols:voivodeships:flag", "voivodeship-flag", "Voivodeship"),
        ("regional_symbols:london_boroughs:flag:quiz", "london-quiz", "2 London boroughs"),
    ]:
        response = await admin_fixture.client.get("/admin/game-sessions", params={"mode": mode, "date": day.isoformat()})
        assert response.status_code == 200
        data = response.json()
        assert data["total"] == 1
        assert data["items"][0]["session_id"] == expected
        assert data["items"][0]["target_name"] == target
        if mode.endswith(":quiz"):
            assert data["items"][0]["quiz_solves"][0]["name"] == "London borough"
        stats = await admin_fixture.client.get("/admin/game-sessions/stats", params={"mode": mode, "date": day.isoformat()})
        assert stats.status_code == 200
        assert stats.json()["total_players"] == 1
        assert stats.json()["target_name"] == target
    filtered = await admin_fixture.client.get("/admin/game-sessions", params={
        "mode": "regional_symbols:london_boroughs:flag", "date": day.isoformat(), "status": "won",
    })
    assert filtered.json()["total"] == 0


async def test_flag_quiz_admin_target_uses_catalog_count(monkeypatch):
    import admin.heraldry_sessions as heraldry_admin

    monkeypatch.setattr(heraldry_admin, "load_flag_catalog", lambda: {1: {}, 2: {}})
    assert heraldry_admin.flag_quiz_target() == "2 Polish counties"

    def unavailable():
        raise heraldry_admin.HTTPException(status_code=503)

    monkeypatch.setattr(heraldry_admin, "load_flag_catalog", unavailable)
    assert heraldry_admin.flag_quiz_target() == "Catalog unavailable"


async def test_admin_live_feed_target_and_source(admin_fixture):
    response = await admin_fixture.client.get("/admin/live-feed")
    assert response.status_code == 200
    data = response.json()
    questions = {(item["mode"], item["id"]): item for item in data["recent_questions"]}
    expected = [
        ("countrydle", 1, "Poland", "local_kb", True, True),
        ("countrydle", 2, "Poland", "fallback", True, False),
        ("powiatdle", 1, "powiat krakowski", "local_kb", True, True),
        ("us_statedle", 1, "Texas", "invalid", False, None),
        ("continental", 1, "France", "local_kb", True, True),
    ]
    for mode, question_id, target, source, valid, answer in expected:
        item = questions[(mode, question_id)]
        assert (item["target_name"], item["source"], item["valid"], item["answer"]) == (
            target, source, valid, answer
        )
    assert questions[("us_statedle", 1)]["target_subtitle"] == "TX"
    assert questions[("countrydle", 1)]["clarification"] == "The country is in Europe."
    guesses = {(item["mode"], item["id"]): item for item in data["recent_guesses"]}
    for guess_id, guess, answer in [(1, "Germany", False), (2, "Poland", True), (3, "Czech Republic", False)]:
        item = guesses[("countrydle", guess_id)]
        assert (item["guess"], item["answer"], item["target_name"]) == (guess, answer, "Poland")


async def test_admin_questions_list_multi_mode(admin_fixture):
    """Verify questions return correct target_name, source, relation, and has_report across modes."""
    response = await admin_fixture.client.get("/admin/questions")
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 5
    assert len(data["items"]) == 5

    items_by_mode = {item["mode"]: item for item in data["items"]}

    # 1. Countrydle question check
    c_q = next(item for item in data["items"] if item["id"] == 1 and item["mode"] == "countrydle")
    assert c_q["target_name"] == "Poland"
    assert c_q["source"] == "local_kb"
    assert c_q["relation"] == "continent"
    assert c_q["clarification"] == "The country is in Europe."
    assert c_q["has_report"] is False
    assert c_q["username"] == "player_bob"
    assert c_q["is_guest"] is False

    # 2. Countrydle question with report and fallback
    reported_q = next(item for item in data["items"] if item["id"] == 2 and item["mode"] == "countrydle")
    assert reported_q["target_name"] == "Poland"
    assert reported_q["source"] == "fallback"
    assert reported_q["has_report"] is True
    assert reported_q["report_id"] == 1
    assert reported_q["is_guest"] is True
    assert "Guest" in reported_q["username"]

    # 3. Powiatdle check
    p_q = items_by_mode["powiatdle"]
    assert p_q["target_name"] == "powiat krakowski"
    assert p_q["source"] == "local_kb"
    assert p_q["relation"] == "license_plate"

    # 4. US Statedle check (Invalid)
    us_q = items_by_mode["us_statedle"]
    assert us_q["target_name"] == "Texas"
    assert us_q["target_subtitle"] == "TX"
    assert us_q["source"] == "invalid"
    assert us_q["valid"] is False

    # 5. Continental check
    cont_q = items_by_mode["continental"]
    assert cont_q["target_name"] == "France"
    assert cont_q["source"] == "local_kb"
    assert cont_q["relation"] == "borders"


async def test_admin_questions_filtering_and_search(admin_fixture):
    """Verify server-side filtering by mode, search substring, source, answer, and report."""
    client = admin_fixture.client

    # 1. Mode filter
    res = await client.get("/admin/questions?mode=powiatdle")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert data["items"][0]["mode"] == "powiatdle"

    # 2. Search substring in question text
    res = await client.get("/admin/questions?search=1974")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert "1974" in data["items"][0]["original_question"]

    # 3. Search target entity name
    res = await client.get("/admin/questions?search=Texas")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert data["items"][0]["target_name"] == "Texas"

    # 4. Source filter: fallback
    res = await client.get("/admin/questions?source=fallback")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert data["items"][0]["source"] == "fallback"

    # 5. Source filter: local_kb
    res = await client.get("/admin/questions?source=local_kb")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 3
    for it in data["items"]:
        assert it["source"] == "local_kb"

    # 6. Source filter: invalid
    res = await client.get("/admin/questions?source=invalid")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert data["items"][0]["valid"] is False

    # 7. Answer filter: YES
    res = await client.get("/admin/questions?answer=yes")
    assert res.status_code == 200
    data = res.json()
    for it in data["items"]:
        assert it["valid"] is True and it["answer"] is True

    # 8. Has report filter: True
    res = await client.get("/admin/questions?has_report=true")
    assert res.status_code == 200
    data = res.json()
    assert data["total"] == 1
    assert data["items"][0]["has_report"] is True


async def test_admin_game_sessions_timeline(admin_fixture):
    """Verify GET /admin/game-sessions returns chronologically ordered timeline events with timestamps."""
    client = admin_fixture.client
    res = await client.get(f"/admin/game-sessions?mode=countrydle&date={admin_fixture.test_date.isoformat()}")
    assert res.status_code == 200
    data = res.json()

    # Only completed sessions are returned (the in-progress guest session is excluded)
    assert data["total"] == 1
    sessions = data["items"]
    assert sessions[0]["is_guest"] is False

    # Find registered user session
    user_sess = sessions[0]
    assert user_sess["username"] == "player_bob"
    assert user_sess["target_name"] == "Poland"
    assert user_sess["status"] == "won"
    assert user_sess["questions_asked"] == 1
    assert user_sess["guesses_made"] == 2
    assert user_sess["duration_seconds"] == 180  # 10:00:00 to 10:03:00 = 180 seconds

    # Timeline ordering check
    tl = user_sess["timeline"]
    assert len(tl) == 3
    assert tl[0]["event_type"] == "question"
    assert tl[0]["question"] == "Is the country in Europe?"
    assert tl[0]["answer"] is True
    assert tl[0]["clarification"] == "The country is in Europe."
    assert tl[0]["source"] == "local_kb"

    assert tl[1]["event_type"] == "guess"
    assert tl[1]["guess"] == "Germany"
    assert tl[1]["correct"] is False

    assert tl[2]["event_type"] == "guess"
    assert tl[2]["guess"] == "Poland"
    assert tl[2]["correct"] is True


async def test_admin_game_sessions_stats(admin_fixture):
    """Verify deduction strategy stats aggregate completed players for the daily target."""
    client = admin_fixture.client
    res = await client.get(f"/admin/game-sessions/stats?mode=countrydle&date={admin_fixture.test_date.isoformat()}")
    assert res.status_code == 200
    stats = res.json()

    assert stats["target_name"] == "Poland"
    assert stats["total_players"] == 1
    assert stats["win_rate_pct"] == 100.0  # 1 completed winner (in-progress guest excluded)

    # Top questions
    assert len(stats["top_questions"]) >= 1
    top_q = next((q for q in stats["top_questions"] if "Europe" in q["text"]), None)
    assert top_q is not None
    assert top_q["count"] == 1
    assert top_q["yes_pct"] == 100.0
    assert top_q["win_correlation"] == 100.0

    # Top guesses
    assert len(stats["top_guesses"]) >= 2
    correct_g = next(g for g in stats["top_guesses"] if g["guess"] == "Poland")
    assert correct_g["correct_pct"] == 100.0

    mistake_g = next(g for g in stats["top_guesses"] if g["guess"] == "Germany")
    assert mistake_g["correct_pct"] == 0.0



async def test_overview_sessions_and_exact_mode_drilldowns(admin_fixture, monkeypatch):
    db = admin_fixture.session.session
    today = admin_fixture.test_date
    monkeypatch.setattr(admin, "get_today_date", lambda: today)


    continents = list(ContinentCode)
    for index, continent in enumerate(continents):
        day_id = index + 1
        if index:
            db.add(ContinentalDay(id=day_id, continent=continent, country_id=1, date=today))
        key = f"continental:{continent.value}"
        db.add(GuestParticipation(
            guest_id="regional-browser", mode=key, day_id=day_id,
            questions_asked=1, guesses_made=0, won=True,
        ))
        db.add(ContinentalState(
            user_id=admin_fixture.user.id, day_id=day_id, questions_asked=1,
            guesses_made=3, is_game_over=True, won=False,
        ))
        db.add(ContinentalQuestion(
            day_id=day_id, guest_id="regional-browser", original_question=f"Question {key}",
            valid=True, answer=True, asked_at=datetime(2026, 9, 20, 12),
        ))
    db.add(FlagdleDay(id=1, country_id=1, date=today))
    db.add(GuestParticipation(
        guest_id="regional-browser", mode="flagdle", day_id=1,
        questions_asked=0, guesses_made=1, won=True,
    ))
    db.add(FlagdleState(user_id=admin_fixture.user.id, day_id=1, guesses_made=6, is_game_over=True, won=False))
    db.add(WojewodztwodleState(user_id=admin_fixture.user.id, day_id=1, questions_asked=1, guesses_made=2, is_game_over=True, won=False))
    db.add(USStatedleState(user_id=admin_fixture.user.id, day_id=1, questions_asked=1, guesses_made=1, is_game_over=True, won=True))
    db.add(PowiatdleState(user_id=admin_fixture.user.id, day_id=1, questions_asked=1, guesses_made=1, is_game_over=True, won=True))
    db.commit()

    response = await admin_fixture.client.get("/admin/overview")
    assert response.status_code == 200
    overview = response.json()
    assert overview["date"] == today.isoformat()
    assert overview["today"]["total_players"] == 2
    modes = {entry["mode_key"]: entry for entry in overview["modes_today"]}
    assert overview["today"]["total_sessions"] == sum(mode["sessions"] for mode in modes.values())
    country_sessions = await admin_fixture.client.get("/admin/game-sessions", params={
        "mode": "countrydle", "date": overview["date"],
    })
    assert modes["countrydle"]["sessions"] == country_sessions.json()["total"]
    for key in [f"continental:{continent.value}" for continent in continents] + ["flagdle"]:
        assert modes[key]["sessions"] == 2
        params = {"mode": key, "date": overview["date"]}
        sessions = await admin_fixture.client.get("/admin/game-sessions", params=params)
        assert sessions.status_code == 200
        assert modes[key]["sessions"] == sessions.json()["total"]
        guest = next(item for item in sessions.json()["items"] if item["is_guest"])
        assert guest["mode"] == key
        assert guest["game_date"] == overview["date"]
        assert guest["status"] == "won"
        account = next(item for item in sessions.json()["items"] if not item["is_guest"])
        assert account["mode"] == key
        assert account["game_date"] == overview["date"]
        stats = await admin_fixture.client.get("/admin/game-sessions/stats", params=params)
        assert stats.status_code == 200
        assert stats.json()["target_name"] == modes[key]["target_name"]
        assert stats.json()["total_players"] == modes[key]["players"]
        if key.startswith("continental:"):
            question = next(q for q in stats.json()["top_questions"] if q["text"] == f"Question {key}")
            assert question["win_correlation"] == 100.0

    for key in ("countrydle", "us_statedle", "powiatdle", "wojewodztwodle"):
        params = {"mode": key, "date": overview["date"]}
        sessions = await admin_fixture.client.get("/admin/game-sessions", params=params)
        stats = await admin_fixture.client.get("/admin/game-sessions/stats", params=params)
        assert sessions.status_code == stats.status_code == 200
        assert sessions.json()["total"] == modes[key]["sessions"]
        assert stats.json()["total_players"] == modes[key]["players"]
        assert sessions.json()["items"]
        assert all(item["mode"] == key and item["game_date"] == overview["date"] for item in sessions.json()["items"])
        assert stats.json()["target_name"] == modes[key]["target_name"]


async def test_overview_and_drilldown_exclude_in_progress_and_abandoned_sessions(admin_fixture, monkeypatch):
    db = admin_fixture.session.session
    monkeypatch.setattr(admin, 'get_today_date', lambda: admin_fixture.test_date)
    db.add(User(id=3, username='abandoned', email='abandoned@example.com'))
    db.add(CountrydleState(user_id=3, day_id=1, questions_asked=3, guesses_made=0, is_game_over=False, won=False))
    db.add_all([
        CountrydleQuestion(user_id=3, day_id=1, original_question='Abandoned question',
                            valid=True, answer=True, explanation='Yes'),
        CountrydleQuestion(user_id=None, guest_id=None, day_id=1, original_question='Legacy question',
                            valid=True, answer=False, explanation='No'),
    ])
    db.commit()
    overview = (await admin_fixture.client.get('/admin/overview')).json()
    summary = next(m for m in overview['modes_today'] if m['mode_key'] == 'countrydle')
    response = await admin_fixture.client.get('/admin/game-sessions', params={
        'mode': 'countrydle', 'date': admin_fixture.test_date.isoformat(),
    })
    assert response.status_code == 200
    data = response.json()
    assert summary['sessions'] == data['total']
    # Abandoned user (3 questions, 0 guesses, is_game_over=False) must NOT appear
    assert not any(item['user_id'] == 3 for item in data['items'])
    assert all(item['status'] in ('won', 'lost') for item in data['items'])
    stats = await admin_fixture.client.get('/admin/game-sessions/stats', params={
        'mode': 'countrydle', 'date': admin_fixture.test_date.isoformat(),
    })
    assert stats.status_code == 200 and stats.json()['total_players'] == summary['players']

async def test_flagdle_legacy_guesses_are_not_a_player_session(admin_fixture, monkeypatch):
    db = admin_fixture.session.session
    day = admin_fixture.test_date
    monkeypatch.setattr(admin, "get_today_date", lambda: day)
    db.add(FlagdleDay(id=1, country_id=1, date=day))
    db.add_all([
        GuestParticipation(guest_id="browser-a", mode="flagdle", day_id=1, guesses_made=2, won=True),
        GuestParticipation(guest_id="browser-b", mode="flagdle", day_id=1, guesses_made=12, won=False),
    ])
    db.add_all(
        FlagdleGuess(day_id=1, country_id=1, guess="Poland", answer=index == 17)
        for index in range(18)
    )
    db.commit()

    params = {"mode": "flagdle", "date": day.isoformat()}
    response = await admin_fixture.client.get("/admin/game-sessions", params=params)
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 2
    assert {(item["status"], item["guesses_made"]) for item in data["items"]} == {("won", 2), ("lost", 12)}
    assert all(item["timeline"] == [] for item in data["items"])
    summary = next(m for m in (await admin_fixture.client.get("/admin/overview")).json()["modes_today"]
                   if m["mode_key"] == "flagdle")
    assert summary["sessions"] == summary["players"] == 2
    stats = (await admin_fixture.client.get("/admin/game-sessions/stats", params=params)).json()
    assert stats["win_rate_pct"] == 50.0
    assert next(g for g in stats["top_guesses"] if g["guess"] == "Poland")["count"] == 18


@pytest.mark.parametrize("mode", ["not-a-mode", "countrydle:asia", "continental:invalid"])
async def test_invalid_exact_session_mode_is_rejected(admin_fixture, mode):
    for endpoint in ("/admin/game-sessions", "/admin/game-sessions/stats"):
        response = await admin_fixture.client.get(endpoint, params={"mode": mode, "date": str(admin_fixture.test_date)})
        assert response.status_code == 400

async def test_admin_invalidate_fallback_answer(admin_fixture):
    """Verify invalidating a question via POST /admin/questions/invalidate-fallback removes cached answer."""
    client = admin_fixture.client
    session = admin_fixture.session

    # Verify cached answer exists initially
    ans = (
        await session.execute(
            select(FallbackAnswer).where(FallbackAnswer.signature == admin_fixture.identity.signature)
        )
    ).scalar_one_or_none()
    assert ans is not None

    # Call invalidate endpoint on q2
    payload = {"mode": "countrydle", "question_id": 2}
    res = await client.post("/admin/questions/invalidate-fallback", json=payload)
    assert res.status_code == 200
    resp_data = res.json()
    assert resp_data["success"] is True
    assert "invalidated" in resp_data["message"]

    # Verify cached answer is deleted from FallbackAnswer
    deleted = (
        await session.execute(
            select(FallbackAnswer).where(FallbackAnswer.signature == admin_fixture.identity.signature)
        )
    ).scalar_one_or_none()
    assert deleted is None

    # Verify signature is blocked in FallbackAnswerBlock
    blocked = (
        await session.execute(
            select(FallbackAnswerBlock).where(FallbackAnswerBlock.signature == admin_fixture.identity.signature)
        )
    ).scalar_one_or_none()
    assert blocked is not None

    # Attempting to invalidate a non-fallback (local_kb) question should return 400
    res_err = await client.post("/admin/questions/invalidate-fallback", json={"mode": "countrydle", "question_id": 1})
    assert res_err.status_code == 400
    assert "not answered by AI fallback" in res_err.json()["detail"]

async def test_admin_endpoints_permission_guard(admin_fixture):
    """Verify unauthorized or non-admin requests are properly rejected."""
    unauthed_client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")

    # 1. Anonymous request -> 401
    app.dependency_overrides.pop(get_admin_user, None)
    app.dependency_overrides.pop(get_current_user, None)
    res_anon = await unauthed_client.get("/admin/questions")
    assert res_anon.status_code == 401
    feed_anon = await unauthed_client.get("/admin/live-feed")
    assert feed_anon.status_code == 401

    # 2. Non-admin user -> 403
    app.dependency_overrides[get_current_user] = lambda: admin_fixture.user
    res_forbidden = await unauthed_client.get("/admin/questions")
    assert res_forbidden.status_code == 403
    feed_forbidden = await unauthed_client.get("/admin/live-feed")
    assert feed_forbidden.status_code == 403

    res_forbidden_sess = await unauthed_client.get("/admin/game-sessions")
    assert res_forbidden_sess.status_code == 403

    res_forbidden_post = await unauthed_client.post(
        "/admin/questions/invalidate-fallback",
        json={"mode": "countrydle", "question_id": 1},
    )
    assert res_forbidden_post.status_code == 403


async def test_admin_game_sessions_deduplicates_linked_guest_and_synced_user_guesses(admin_fixture):
    """When a guest played and then logged in (linking guest_id to user_id), Admin must not show duplicate guesses."""
    from db.models import CountrydleGuess, GuestParticipation

    session = admin_fixture.session
    user = admin_fixture.user
    day_id = 1
    guest_id = "6d1ade44-aaaa-4bbb-8ccc-1234567890ab"

    # Simulate legacy duplicate state: guest row + linked GuestParticipation + synced user row
    session.add(GuestParticipation(
        guest_id=guest_id, mode="countrydle", day_id=day_id,
        user_id=user.id, questions_asked=0, guesses_made=1, won=True,
    ))
    session.add(CountrydleGuess(
        id=9001, day_id=day_id, user_id=None, guest_id=guest_id,
        guess="Poland", answer=True,
    ))
    await session.flush()

    res = await admin_fixture.client.get(
        f"/admin/game-sessions?mode=countrydle&date={admin_fixture.test_date.isoformat()}"
    )
    assert res.status_code == 200
    items = res.json()["items"]
    user_sess = next(i for i in items if i["user_id"] == user.id)
    # Must NOT have added the linked guest guess (9001) on top of the user's own 2 seeded guess rows
    guess_events = [e for e in user_sess["timeline"] if e["event_type"] == "guess"]
    assert len(guess_events) == 2
    assert 9001 not in [e["id"] for e in guess_events]


async def test_admin_overview_and_sessions_include_map_quizzes_plates_shades_and_border_hop(
    admin_fixture, monkeypatch
):
    """All Map Quizzes, License Plates Quiz, Flag Shades, Border Hop, and Atlas Link appear in Overview & Sessions."""
    db = admin_fixture.session.session
    day = admin_fixture.test_date
    monkeypatch.setattr(admin, "get_today_date", lambda: day)
    monkeypatch.setattr("admin.extra_sessions.resolve_border_hop_target", lambda border_mode, _d, fallback: f"{border_mode} route")
    monkeypatch.setattr("admin.extra_sessions.resolve_atlas_link_target", lambda _d: "Chile")

    now = datetime(2026, 9, 20, 12, 0, tzinfo=timezone.utc)
    later = now + timedelta(minutes=2)

    db.add(Powiat(id=2, nazwa="powiat bocheński"))

    # 1. PowiatMapQuizSession: 1 won auth, 1 lost guest, 1 in-progress guest (excluded)
    db.add_all([
        PowiatMapQuizSession(
            id="pmq-win",
            date=day,
            user_id=admin_fixture.user.id,
            guest_id=None,
            targets=[{"id": 1, "name": "powiat krakowski"}, {"id": 2, "name": "powiat bocheński"}],
            answers=[
                {"round": 0, "guess_id": 1, "correct": True},
                {"round": 1, "guess_id": 1, "correct": False},
            ],
            score=7,
            started_at=now,
            completed_at=later,
        ),
        PowiatMapQuizSession(
            id="pmq-loss",
            date=day,
            user_id=None,
            guest_id="guest-pmq-1",
            targets=[{"id": 1, "name": "powiat krakowski"}],
            answers=[{"round": 0, "guess_id": 2, "correct": False}],
            score=4,
            started_at=now,
            completed_at=later,
        ),
        PowiatMapQuizSession(
            id="pmq-open",
            date=day,
            user_id=None,
            guest_id="guest-pmq-open",
            targets=[{"id": 1, "name": "powiat krakowski"}],
            answers=[],
            score=0,
            started_at=now,
            completed_at=None,
        ),
    ])

    # 2. MapQuizDailySession for us_states, london_boroughs, england_counties (+1 open excluded)
    db.add_all([
        MapQuizDailySession(
            id="mq-us-1",
            date=day,
            scope="us_states",
            user_id=admin_fixture.user.id,
            guest_id=None,
            targets=[1],
            answers=[{
                "round": 1, "target_id": 1, "target_name": "Texas",
                "clicked_id": 1, "clicked_name": "Texas", "correct": True, "at": later.isoformat(),
            }],
            score=8,
            points=800,
            started_at=now,
            completed_at=later,
        ),
        MapQuizDailySession(
            id="mq-us-open",
            date=day,
            scope="us_states",
            user_id=None,
            guest_id="guest-us-open",
            targets=[1],
            answers=[],
            score=0,
            started_at=now,
            completed_at=None,
        ),
        MapQuizDailySession(
            id="mq-lon-1",
            date=day,
            scope="london_boroughs",
            user_id=None,
            guest_id="guest-lon-1",
            targets=[1],
            answers=[{
                "round": 1, "target_id": 1, "target_name": "Camden",
                "clicked_id": 2, "clicked_name": "Hackney", "correct": False, "at": later.isoformat(),
            }],
            score=5,
            points=500,
            started_at=now,
            completed_at=later,
        ),
        MapQuizDailySession(
            id="mq-eng-1",
            date=day,
            scope="england_counties",
            user_id=admin_fixture.user.id,
            guest_id=None,
            targets=[1],
            answers=[{
                "round": 1, "target_id": 1, "target_name": "Kent",
                "clicked_id": 1, "clicked_name": "Kent", "correct": True, "at": later.isoformat(),
            }],
            score=9,
            points=900,
            started_at=now,
            completed_at=later,
        ),
    ])

    # 3. License Plates Quiz (QuizRun county:plates + QuizSolve)
    db.add(QuizRun(
        id="plates-run-1",
        user_id=admin_fixture.user.id,
        entity_scope="county",
        symbol_mode="plates",
        status="completed",
        started_at=now,
        finished_at=later,
        elapsed_seconds=45.5,
        solved_count=1,
    ))
    db.add(QuizSolve(run_id="plates-run-1", powiat_id=1, elapsed_seconds=12.5))

    # 4. Flag Shades, Border Hop, and a legacy map_quiz_* ModeResultRecord (must NOT double-count)
    db.add_all([
        ModeResultRecord(
            id="mr-shades-1",
            mode="flag_shades",
            date=day,
            user_id=admin_fixture.user.id,
            completed=True,
            won=True,
            points=900,
            guesses_used=3,
            elapsed_seconds=19.2,
            completed_at=later,
        ),
        ModeResultRecord(
            id="mr-bh-world",
            mode="border_hop",
            date=day,
            user_id=None,
            guest_id="guest-bh-1",
            completed=True,
            won=True,
            points=1000,
            guesses_used=4,
            score=4,
            max_score=4,
            elapsed_seconds=22.0,
            completed_at=later,
        ),
        ModeResultRecord(
            id="mr-bh-powiaty",
            mode="border_hop:powiaty",
            date=day,
            user_id=admin_fixture.user.id,
            completed=True,
            won=True,
            points=700,
            guesses_used=6,
            score=6,
            max_score=4,
            elapsed_seconds=31.0,
            completed_at=later,
        ),
        ModeResultRecord(
            id="mr-bh-us",
            mode="border_hop:us_states",
            date=day,
            user_id=None,
            guest_id="guest-bh-us",
            completed=True,
            won=True,
            points=400,
            guesses_used=8,
            score=8,
            max_score=3,
            elapsed_seconds=40.0,
            completed_at=later,
        ),
        ModeResultRecord(
            id="mr-atlas",
            mode="atlas_link",
            date=day,
            user_id=None,
            guest_id="guest-atlas",
            completed=True,
            won=True,
            points=600,
            guesses_used=5,
            elapsed_seconds=50.0,
            completed_at=later,
        ),
        ModeResultRecord(
            id="mr-legacy-mq",
            mode="map_quiz_powiaty",
            date=day,
            user_id=admin_fixture.user.id,
            completed=True,
            won=True,
            points=1000,
            guesses_used=10,
            score=10,
            completed_at=later,
        ),
    ])
    db.commit()

    overview_res = await admin_fixture.client.get("/admin/overview", params={"refresh": "true"})
    assert overview_res.status_code == 200
    overview = overview_res.json()
    modes = {entry["mode_key"]: entry for entry in overview["modes_today"]}

    # Every mode included in headline today.total_sessions is represented cleanly in modes_today
    assert overview["today"]["total_sessions"] == sum(m["sessions"] for m in overview["modes_today"])

    assert modes["map_quiz:powiaty"]["sessions"] == 2
    assert modes["map_quiz:powiaty"]["winners"] == 1
    assert modes["map_quiz:powiaty"]["win_rate_pct"] == 50.0
    assert modes["map_quiz:powiaty"]["guesses"] == 3

    assert modes["map_quiz:us_states"]["sessions"] == 1
    assert modes["map_quiz:us_states"]["winners"] == 1
    assert modes["map_quiz:london_boroughs"]["sessions"] == 1
    assert modes["map_quiz:london_boroughs"]["winners"] == 0
    assert modes["map_quiz:england_counties"]["sessions"] == 1
    assert modes["map_quiz:england_counties"]["winners"] == 1

    assert modes["plates_quiz"]["sessions"] == 1
    assert modes["plates_quiz"]["winners"] == 1
    assert modes["flag_shades"]["sessions"] == 1
    assert modes["flag_shades"]["guesses"] == 3
    assert modes["border_hop"]["sessions"] == 1
    assert modes["border_hop:powiaty"]["sessions"] == 1
    assert modes["border_hop:us_states"]["sessions"] == 1
    assert modes["atlas_link"]["sessions"] == 1
    assert modes["atlas_link"]["winners"] == 1
    assert modes["atlas_link"]["guesses"] == 5
    assert modes["atlas_link"]["target_name"] == "Chile"

    # Drilldown & stats checks for powiat map quiz (including clicked powiat name resolution & filters)
    pmq_all = await admin_fixture.client.get(
        "/admin/game-sessions", params={"mode": "map_quiz:powiaty", "date": day.isoformat()}
    )
    assert pmq_all.status_code == 200
    assert pmq_all.json()["total"] == 2
    win_item = next(item for item in pmq_all.json()["items"] if item["status"] == "won")
    assert win_item["solved_count"] == 7
    assert win_item["timeline"][0]["guess"] == "R1: powiat krakowski"
    assert win_item["timeline"][1]["guess"] == "R2: powiat bocheński \u2192 powiat krakowski"

    pmq_guest_lost = await admin_fixture.client.get(
        "/admin/game-sessions",
        params={"mode": "map_quiz:powiaty", "date": day.isoformat(), "status": "lost", "player_type": "guest"},
    )
    assert pmq_guest_lost.status_code == 200
    assert pmq_guest_lost.json()["total"] == 1
    assert pmq_guest_lost.json()["items"][0]["timeline"][0]["guess"] == "R1: powiat krakowski \u2192 powiat bocheński"

    pmq_stats = await admin_fixture.client.get(
        "/admin/game-sessions/stats", params={"mode": "map_quiz:powiaty", "date": day.isoformat()}
    )
    assert pmq_stats.status_code == 200
    assert pmq_stats.json()["total_players"] == 2
    assert pmq_stats.json()["win_rate_pct"] == 50.0
    assert pmq_stats.json()["top_guesses"][0]["guess"] == "powiat krakowski"

    # US states map quiz, License plates quiz, Flag shades, Border hop drilldowns & stats
    for key in ("map_quiz:us_states", "plates_quiz", "flag_shades", "border_hop", "atlas_link"):
        sess_res = await admin_fixture.client.get(
            "/admin/game-sessions", params={"mode": key, "date": day.isoformat()}
        )
        stat_res = await admin_fixture.client.get(
            "/admin/game-sessions/stats", params={"mode": key, "date": day.isoformat()}
        )
        assert sess_res.status_code == 200
        assert stat_res.status_code == 200
        assert sess_res.json()["total"] == 1
        assert stat_res.json()["total_players"] == 1
        assert stat_res.json()["win_rate_pct"] == 100.0


async def test_admin_questions_and_sessions_track_persisted_invalid_questions(admin_fixture):
    session = admin_fixture.session
    user = admin_fixture.user

    invalid_q = CountrydleQuestion(
        id=9101,
        day_id=1,
        user_id=user.id,
        original_question="Tell me the country?",
        question="Tell me the country?",
        valid=False,
        answer=None,
        explanation="Not a yes/no question.",
        context="local_planner:invalid",
        asked_at=datetime(2026, 9, 20, 10, 0, 30),
    )
    session.add(invalid_q)
    session.add(
        AnswerReport(
            mode="countrydle",
            question_id=9101,
            reporter_id=user.id,
            comment="Rejected unfairly",
            details={
                "original_question": "Tell me the country?",
                "question": "Tell me the country?",
                "valid": False,
                "answer": None,
                "explanation": "Not a yes/no question.",
                "context": "local_planner:invalid",
                "day_id": 1,
                "game_date": "2026-09-20",
                "target_name": "Poland",
                "server_version": None,
                "fact_provenance": [],
            },
        )
    )
    await session.commit()

    q_invalid_src = await admin_fixture.client.get(
        "/admin/questions",
        params={"mode": "countrydle", "source": "invalid", "answer": "invalid"},
    )
    assert q_invalid_src.status_code == 200
    items = q_invalid_src.json()["items"]
    assert any(
        item["id"] == 9101
        and item["valid"] is False
        and item["source"] == "invalid"
        and item["has_report"] is True
        for item in items
    )

    sess_res = await admin_fixture.client.get(
        "/admin/game-sessions",
        params={"mode": "countrydle", "date": "2026-09-20"},
    )
    assert sess_res.status_code == 200
    user_session = next(item for item in sess_res.json()["items"] if item["user_id"] == user.id)
    # Invalid question appears in timeline for inspection, but does not inflate consumed questions_asked
    assert any(ev["event_type"] == "question" and ev["id"] == 9101 and ev["valid"] is False for ev in user_session["timeline"])
    assert user_session["questions_asked"] == 1
