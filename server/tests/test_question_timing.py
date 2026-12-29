"""Tests for per-question response timing persistence, classification, and reporting."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
from logging.config import fileConfig
from pathlib import Path
import time

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from db.base import Base
from db.models.continental import ContinentalDay, ContinentalQuestion
from db.models.country import Country
from db.models.countrydle import CountrydleDay
from db.models.flagdle import FlagdleDay, FlagdleQuestion
from db.models.question import CountrydleQuestion
from db.models.us_state import USState
from db.models.us_statedle import USStatedleDay, USStatedleQuestion
from db.repositories.continental import ContinentalQuestionRepository
from db.repositories.flagdle import FlagdleQuestionRepository
from db.repositories.question import CountrydleQuestionsRepository
from db.repositories.us_statedle import USStatedleQuestionRepository
from schemas.countrydle import FullQuestionDisplay, QuestionCreate, QuestionDisplay
from schemas.us_statedle import USStateQuestionCreate
from utils.question_timing import (
    attach_question_timing,
    build_question_latency_report,
    classify_route_source,
    summarize_latencies,
    wilson_ci95_pct,
)


def _qc(**overrides) -> QuestionCreate:
    defaults = dict(
        original_question="Is it in Europe?",
        question="Is it in Europe?",
        valid=True,
        answer=True,
        explanation="Yes.",
        user_id=None,
        day_id=1,
        context="local_kb:continent",
    )
    defaults.update(overrides)
    return QuestionCreate(**defaults)


class TestClassifyAndAttach:
    def test_template_route(self):
        ev = {"planner": {"provider": "template", "duration_ms": 12.4}, "template_answered": True}
        qc = _qc()
        assert classify_route_source(ev, qc) == "template"
        attach_question_timing(qc, ev, time.perf_counter() - 0.05)
        assert qc.route_source == "template"
        assert qc.planner_ms == 12
        assert qc.fallback_ms is None
        assert qc.response_ms is not None and qc.response_ms >= 40

    def test_plan_cache_route(self):
        ev = {"planner": {"provider": "gemini", "cache_hit": True, "duration_ms": 8.2}}
        qc = _qc()
        assert classify_route_source(ev, qc) == "plan_cache"
        attach_question_timing(qc, ev, time.perf_counter() - 0.02)
        assert qc.route_source == "plan_cache"
        assert qc.planner_ms == 8
        assert qc.fallback_ms is None

    def test_planner_route(self):
        ev = {
            "planner": {
                "provider": "gemini",
                "cache_hit": False,
                "attempts": [{"model": "gemini-2.5-flash-lite"}],
                "duration_ms": 1823.7,
            }
        }
        qc = _qc()
        assert classify_route_source(ev, qc) == "planner"
        attach_question_timing(qc, ev, time.perf_counter() - 0.1)
        assert qc.route_source == "planner"
        assert qc.planner_ms == 1824
        assert qc.fallback_ms is None

    def test_fallback_route(self):
        ev = {
            "planner": {"provider": "gemini", "cache_hit": False, "duration_ms": 2010.0},
            "retrieval_duration_ms": 220.4,
            "fallback": {"provider": "gemini", "cache_hit": False, "duration_ms": 1540.3},
        }
        qc = _qc(context="rag fragment")
        assert classify_route_source(ev, qc) == "fallback"
        attach_question_timing(qc, ev, time.perf_counter() - 0.1)
        assert qc.route_source == "fallback"
        assert qc.planner_ms == 2010
        assert qc.fallback_ms == 1761

    def test_fallback_cache_route(self):
        ev = {
            "planner": {"provider": "gemini", "cache_hit": True, "duration_ms": 10.0},
            "retrieval_duration_ms": 200.0,
            "fallback": {"provider": "answer_cache", "cache_hit": True, "duration_ms": 5.0},
        }
        qc = _qc(context="rag fragment")
        assert classify_route_source(ev, qc) == "fallback_cache"
        attach_question_timing(qc, ev, time.perf_counter())
        assert qc.route_source == "fallback_cache"
        assert qc.fallback_ms == 205

    def test_deterministic_invalid_maps_to_template(self):
        ev = {"planner": {"provider": "template", "deterministic_invalid": True, "cache_hit": False}}
        qc = _qc(valid=False, answer=None, context="local_planner:invalid")
        assert classify_route_source(ev, qc) == "template"

    def test_untagged_invalid_maps_to_invalid(self):
        qc = _qc(valid=False, answer=None, context="local_planner:invalid")
        assert classify_route_source({}, qc) == "invalid"

    def test_llm_invalid_maps_to_planner(self):
        ev = {"planner": {"provider": "gemini", "cache_hit": False, "attempts": [{}]}}
        qc = _qc(valid=False, answer=None, context="local_planner:invalid")
        assert classify_route_source(ev, qc) == "planner"

    def test_attach_handles_none_safely(self):
        attach_question_timing(None, {}, time.perf_counter())


class TestStatsHelpers:
    def test_summarize_empty(self):
        res = summarize_latencies([])
        assert res["n"] == 0
        assert res["mean_ms"] is None
        assert res["mean_ci95_ms"] is None
        assert res["p95_ms"] is None

    def test_summarize_single(self):
        res = summarize_latencies([120])
        assert res == {
            "n": 1,
            "mean_ms": 120.0,
            "sd_ms": None,
            "mean_ci95_ms": None,
            "p50_ms": 120.0,
            "p90_ms": 120.0,
            "p95_ms": 120.0,
            "min_ms": 120.0,
            "max_ms": 120.0,
        }

    def test_summarize_sample(self):
        res = summarize_latencies([100, 200, 300, 400, 500])
        assert res["n"] == 5
        assert res["mean_ms"] == 300.0
        assert res["p50_ms"] == 300.0
        assert res["p90_ms"] == 460.0
        assert res["p95_ms"] == 480.0
        assert res["min_ms"] == 100.0
        assert res["max_ms"] == 500.0
        assert res["mean_ci95_ms"] is not None
        assert res["mean_ci95_ms"][0] < 300.0 < res["mean_ci95_ms"][1]

    def test_wilson_ci95_pct(self):
        assert wilson_ci95_pct(0, 0) is None
        lo, hi = wilson_ci95_pct(50, 100)
        assert 39.0 < lo < 42.0
        assert 58.0 < hi < 61.0


@pytest.mark.asyncio
async def test_persistence_and_report_and_flagdle_regression():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    async with session_factory() as session:
        country = Country(name="Poland", md_file="poland.md")
        state = USState(name="Texas")
        session.add_all([country, state])
        await session.flush()

        today = now.date()
        c_day = CountrydleDay(country_id=country.id, date=today)
        cont_day = ContinentalDay(continent="europe", country_id=country.id, date=today)
        us_day = USStatedleDay(us_state_id=state.id, date=today)
        flag_day = FlagdleDay(country_id=country.id, date=today)
        session.add_all([c_day, cont_day, us_day, flag_day])
        await session.flush()

        c_repo = CountrydleQuestionsRepository(session)
        cont_repo = ContinentalQuestionRepository(session)
        us_repo = USStatedleQuestionRepository(session)
        flag_repo = FlagdleQuestionRepository(session)

        # Save timed Countrydle rows across all 4 core paths + 1 old row + 1 untimed row.
        saved_c = await c_repo.create_question(
            _qc(day_id=c_day.id, response_ms=60, route_source="template", planner_ms=20)
        )
        await c_repo.create_question(
            _qc(day_id=c_day.id, response_ms=80, route_source="template", planner_ms=25)
        )
        await c_repo.create_question(
            _qc(day_id=c_day.id, response_ms=90, route_source="plan_cache", planner_ms=10)
        )
        await c_repo.create_question(
            _qc(day_id=c_day.id, response_ms=1800, route_source="planner", planner_ms=1750)
        )
        await c_repo.create_question(
            _qc(
                day_id=c_day.id,
                response_ms=3900,
                route_source="fallback",
                planner_ms=2000,
                fallback_ms=1850,
            )
        )
        await c_repo.create_question(
            _qc(day_id=c_day.id, response_ms=None, route_source=None)
        )
        old_row = await c_repo.create_question(
            _qc(day_id=c_day.id, response_ms=9999, route_source="planner", planner_ms=9900)
        )
        old_row.asked_at = now - timedelta(days=45)

        # Continental explicitly maps the 4 timing fields in create_question.
        saved_cont = await cont_repo.create_question(
            _qc(day_id=cont_day.id, response_ms=120, route_source="template", planner_ms=30)
        )
        assert saved_cont.response_ms == 120
        assert saved_cont.route_source == "template"
        assert saved_cont.planner_ms == 30

        # USStatedle persists via model_dump().
        saved_us = await us_repo.create_question(
            USStateQuestionCreate(
                user_id=None,
                day_id=us_day.id,
                original_question="Is it coastal?",
                question="Is it coastal?",
                valid=True,
                answer=True,
                explanation="Yes.",
                context="local_kb:is_coastal",
                response_ms=150,
                route_source="plan_cache",
                planner_ms=12,
                fallback_ms=None,
            )
        )
        assert saved_us.response_ms == 150
        assert saved_us.route_source == "plan_cache"

        # Flagdle reuses QuestionCreate and must pop timing fields cleanly.
        saved_flag = await flag_repo.create_question(
            _qc(day_id=flag_day.id, response_ms=55, route_source="template", planner_ms=15)
        )
        assert isinstance(saved_flag, FlagdleQuestion)

        await session.commit()

        # Verify saved Countrydle fields and that player-facing schemas exclude them.
        fetched = (await session.scalars(select(CountrydleQuestion).where(CountrydleQuestion.id == saved_c.id))).one()
        assert (fetched.response_ms, fetched.route_source, fetched.planner_ms, fetched.fallback_ms) == (
            60, "template", 20, None
        )
        assert "response_ms" not in QuestionDisplay.model_fields
        assert "route_source" not in QuestionDisplay.model_fields
        assert "response_ms" not in FullQuestionDisplay.model_fields
        assert "route_source" not in FullQuestionDisplay.model_fields

        report = await build_question_latency_report(session, days=30, mode="countrydle")
        assert report["total_timed_questions"] == 5
        assert report["buckets"]["template"]["n"] == 2
        assert report["buckets"]["template"]["mean_ms"] == 70.0
        assert report["buckets"]["template"]["share_pct"] == 40.0
        assert report["buckets"]["plan_cache"]["n"] == 1
        assert report["buckets"]["planner"]["n"] == 1
        assert report["buckets"]["planner"]["planner_stage_mean_ms"] == 1750.0
        assert report["buckets"]["fallback"]["n"] == 1
        assert report["buckets"]["fallback"]["fallback_stage_mean_ms"] == 1850.0
        assert report["buckets"]["all"]["n"] == 5

        all_report = await build_question_latency_report(session, days=30, mode="all")
        assert all_report["total_timed_questions"] == 7
        assert all_report["buckets"]["template"]["n"] == 3
        assert all_report["buckets"]["plan_cache"]["n"] == 2

    await engine.dispose()


def test_alembic_env_preserves_existing_loggers():
    env_path = Path(__file__).resolve().parents[1] / "alembic" / "env.py"
    env_text = env_path.read_text(encoding="utf-8")
    assert "disable_existing_loggers=False" in env_text

    # Confirm running fileConfig with the project's alembic.ini does not disable the app logger.
    app_logger = logging.getLogger("countrydle")
    app_logger.disabled = False
    ini_path = Path(__file__).resolve().parents[1] / "alembic.ini"
    fileConfig(str(ini_path), disable_existing_loggers=False)
    assert app_logger.disabled is False


@pytest.mark.asyncio
async def test_admin_question_latency_endpoint_validation():
    from fastapi import HTTPException
    from admin.question_latency import get_question_latency

    with pytest.raises(HTTPException) as exc:
        await get_question_latency(days=30, mode="nonexistent_mode", admin=None, session=None)
    assert exc.value.status_code == 400

