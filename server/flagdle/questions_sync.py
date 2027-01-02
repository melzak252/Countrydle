"""Flagdle question answering and guest-to-account sync endpoints."""

from __future__ import annotations

import asyncio
from datetime import datetime
import logging
from typing import Optional, Union

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from countrydle.local_answering import execute_local_plan
from countrydle.local_planner import analyze_question_for_local_plan
from db import get_db
from db.models import User
from db.models.flagdle import FlagdleGuess, FlagdleQuestion, FlagdleState
from db.repositories.country import CountryRepository
from db.repositories.flagdle import (
    FlagdleDayRepository,
    FlagdleQuestionRepository,
    FlagdleStateRepository,
)
from db.repositories.question_accounting import (
    claim_guest_progress,
    consume_question,
    lock_question_state,
    parse_guest_sync_date,
    record_invalid_question,
)
from flagdle.gameplay import get_state
from flagdle.shades import flagdle_attr
from game_logic import FLAGDLE_CONFIG
from schemas.countrydle import InvalidQuestionDisplay, QuestionBase, QuestionCreate
from schemas.flagdle import (
    FlagdleQuestionDisplay,
    FlagdleStateResponse,
    FlagdleSyncSchema,
)
from users.utils import get_current_or_guest_user, get_current_user
from utils.explanation_sanitizer import sanitize_explanation_for_player
from utils.guest_session import (
    get_guest_identity,
    get_guest_question_history,
    link_guest_participation,
    record_guest_action,
)
from utils.question_rate_limit import enforce_question_attempt_limit

logger = logging.getLogger("countrydle.flagdle")

router = APIRouter()


@router.post(
    "/question",
    response_model=Union[FlagdleQuestionDisplay, InvalidQuestionDisplay],
    dependencies=[Depends(enforce_question_attempt_limit)],
)
async def ask_flag_question(
    question: QuestionBase,
    request: Request,
    response: Response,
    user: Optional[User] = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    """Allows unlimited verified flag questions without counting unresolved attempts."""
    user_id = user.id if user else None
    day_id = 0
    now = datetime.now()
    try:
        day_repo = FlagdleDayRepository(session)
        today_flag = await day_repo.get_today_flag()
        if not today_flag:
            today_flag = await day_repo.generate_new_day_flag()
        day_id = today_flag.id
        target_country = today_flag.country
        if not target_country:
            target_country = await CountryRepository(session).get(today_flag.country_id)

        planner_fn = flagdle_attr("analyze_question_for_local_plan", analyze_question_for_local_plan)
        executor_fn = flagdle_attr("execute_local_plan", execute_local_plan)

        plan = await asyncio.to_thread(planner_fn, question.question)
        answer = None
        explanation = plan.explanation or "Please ask a valid yes/no question about the flag or country."
        if not plan.valid:
            invalid_create = QuestionCreate(
                original_question=question.question,
                question=getattr(plan, "improved_question", None) or question.question,
                valid=False,
                answer=None,
                user_id=user_id,
                day_id=day_id,
                explanation=explanation,
                context="local_planner:invalid",
            )
            return await record_invalid_question(
                session,
                FlagdleQuestionRepository(session),
                invalid_create,
                FlagdleQuestionDisplay,
                day_id=day_id,
                user=user,
                request=request,
                response=response,
            )
        if plan.plan and target_country:
            answer = await asyncio.to_thread(
                executor_fn,
                plan.plan,
                target_country.name,
                plan.improved_question or question.question,
            )
        explanation = (
            "Could not verify this question with local flag facts. "
            "Ask about flag colors, stripes, symbols, or country geography."
        )
        if answer is None or type(answer.answer) is not bool:
            return InvalidQuestionDisplay(
                id=0,
                original_question=question.question,
                valid=False,
                answer=None,
                user_id=user_id,
                day_id=day_id,
                asked_at=now,
                explanation=explanation,
            )

        question_create = QuestionCreate(
            original_question=question.question,
            question=answer.question,
            valid=True,
            answer=answer.answer,
            user_id=user_id,
            day_id=day_id,
            guest_id=get_guest_identity(request, response) if user is None else None,
            explanation=sanitize_explanation_for_player(answer.explanation),
            context=f"flag_kb:{answer.relation}",
            fact_provenance=answer.fact_provenance,
        )
        if user is None:
            record_action_fn = flagdle_attr("record_guest_action", record_guest_action)
            guest_history_fn = flagdle_attr("get_guest_question_history", get_guest_question_history)
            await record_action_fn(session, request, response, "flagdle", day_id, question=True)
            participation, _ = await guest_history_fn(
                session, request, "flagdle", day_id, FlagdleQuestion
            )
            terminal = bool(
                participation
                and (participation.won or participation.guesses_made >= FLAGDLE_CONFIG.max_guesses)
            )
        else:
            state = await consume_question(
                session, FlagdleState, user_id, day_id, None, FLAGDLE_CONFIG.max_guesses
            )
            terminal = state.is_game_over
        saved_question = await FlagdleQuestionRepository(session).create_question(question_create)
        result = FlagdleQuestionDisplay.model_validate(saved_question, context={"terminal": terminal})
        await session.commit()
        return result
    except HTTPException:
        await session.rollback()
        raise
    except Exception:
        await session.rollback()
        logger.exception("Could not answer flag question")
        return InvalidQuestionDisplay(
            id=0,
            original_question=question.question,
            valid=False,
            answer=None,
            user_id=user_id,
            day_id=day_id,
            asked_at=now,
            explanation="Could not verify this question right now. Your turn was not deducted.",
        )


@router.post("/sync", response_model=FlagdleStateResponse)
async def sync_guest_data(
    sync_data: FlagdleSyncSchema,
    request: Request,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    """Reconciles guest localStorage progress into user profile upon authentication."""
    game_date = parse_guest_sync_date(sync_data.date)

    day_repo = FlagdleDayRepository(session)
    day_flag = await day_repo.get_day_flag_by_date(game_date)
    if not day_flag:
        raise HTTPException(status_code=404, detail="Game for this date not found.")

    state_repo = FlagdleStateRepository(session)
    state = await state_repo.get_state(user, day_flag)
    if state is None:
        state = await state_repo.create_state(
            user, day_flag, max_guesses=FLAGDLE_CONFIG.max_guesses
        )

    state = await lock_question_state(session, FlagdleState, user.id, day_flag.id) or state
    # Server state takes strict precedence if user already played on server
    link_guest_fn = flagdle_attr("link_guest_participation", link_guest_participation)
    if state.guesses_made > 0:
        linked = await link_guest_fn(session, request, "flagdle", day_flag.id, user.id)
        if linked is not None:
            state.questions_asked = max(state.questions_asked, linked)
            await state_repo.update_state(state)
        return await get_state(request=request, user=user, session=session)

    await claim_guest_progress(
        session, request, state, "flagdle", FLAGDLE_CONFIG, FlagdleGuess, FlagdleQuestion,
        claims_guesses=bool(sync_data.guesses),
    )
    state.revealed_stage = 12 if state.is_game_over else min(12, state.guesses_made + 1)

    if state.won:
        streak = (await state_repo.get_current_streak(user.id, day_flag.date)) + 1
        elapsed = sync_data.guesses[-1].elapsed_seconds if sync_data.guesses else None
        state.points = await state_repo.calc_points(state, elapsed_seconds=elapsed, streak=streak)

    await state_repo.update_state(state)
    return await get_state(request=request, user=user, session=session)
