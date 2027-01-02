from db.models.continental import ContinentalState
from db.repositories.question_accounting import (
    consume_question, is_answered, record_invalid_question, unresolved_question, check_question_available,
    lock_question_state, claim_guest_progress, parse_guest_sync_date,
)
from datetime import datetime
import time
from typing import List, Union
from utils.question_timing import attach_question_timing

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

import countrydle.utils as gutils
from continental.utils import (
    CONTINENT_TITLE_MAP,
    format_continental_guesses,
    get_continent_countries,
    is_eligible_candidate,
)
from db import get_db
from db.models import User
from db.models.continental import ContinentCode, ContinentalGuess, ContinentalQuestion
from db.models.guest_participation import GuestParticipation
from db.repositories.continental import (
    ContinentalDayRepository,
    ContinentalGuessRepository,
    ContinentalQuestionRepository,
    ContinentalStateRepository,
)
from db.repositories.country import CountryRepository
from db.repositories.user import UserRepository
from game_logic import CONTINENTAL_CONFIG, GameRules, GameState, is_direct_name_win_plan
from qdrant.utils import add_question_to_qdrant
from schemas.continental import (
    ContinentalEndStateResponse,
    ContinentalGuessBase,
    ContinentalGuessCreate,
    ContinentalGuessDisplay,
    ContinentalQuestionBase,
    ContinentalQuestionDisplay,
    ContinentalStateResponse,
    ContinentalStateSchema,
    ContinentalSyncSchema,
    DayContinentalDisplay,
    InvalidContinentalQuestionDisplay,
)
from schemas.country import CountryDisplay
from schemas.countrydle import LeaderboardEntry, QuestionCreate
from schemas.user import UserDisplay
from users.utils import get_admin_user, get_current_or_guest_user, get_current_user
from utils.geo import enhance_guess_with_hint
from utils.guest_session import (
    create_guest_game_token, record_guest_action, link_guest_participation,
    get_guest_identity, get_guest_question_history, read_guest_identity,
)
from utils.question_rate_limit import enforce_question_attempt_limit



router = APIRouter(prefix="/continental")

game_rules = GameRules(CONTINENTAL_CONFIG)


def db_state_to_game_state(db_state) -> GameState:
    """Convert DB state to logic GameState."""
    return GameState(
        questions_used=db_state.questions_asked,
        guesses_used=db_state.guesses_made,
        is_won=db_state.won,
        is_lost=db_state.is_game_over and not db_state.won,
    )


@router.get("/admin/questions")
async def get_admin_questions(
    continent: ContinentCode | None = Query(None),
    limit: int | None = Query(None, ge=1, le=200),
    offset: int = Query(0, ge=0),
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    repository = ContinentalQuestionRepository(session)
    if limit is None:
        return await repository.get_all_questions(continent=continent)
    items = await repository.get_all_questions(limit=limit, offset=offset, continent=continent)
    total = await repository.count_questions(continent=continent)
    return {"items": items, "total": total, "limit": limit, "offset": offset}

@router.post("/{continent}/sync", response_model=ContinentalStateResponse)
async def sync_guest_data(
    continent: ContinentCode,
    sync_data: ContinentalSyncSchema,
    request: Request,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    game_date = parse_guest_sync_date(sync_data.date)

    day_repo = ContinentalDayRepository(session)
    state_repo = ContinentalStateRepository(session)

    day = await day_repo.get_day_by_date(continent, game_date)
    if not day:
        raise HTTPException(status_code=404, detail="Game for this date not found.")

    state = await state_repo.get_state(
        user,
        day,
        max_questions=CONTINENTAL_CONFIG.max_questions,
        max_guesses=CONTINENTAL_CONFIG.max_guesses,
    )
    state = await lock_question_state(session, ContinentalState, user.id, day.id) or state

    # If user already has progress on server, ignore guest sync
    if state.questions_asked > 0 or state.guesses_made > 0:
        linked = await link_guest_participation(session, request, f"continental:{continent.value}", day.id, user.id)
        if linked is not None:
            await session.commit()
        return await get_state(continent, user, session)

    await claim_guest_progress(
        session, request, state, f"continental:{continent.value}", CONTINENTAL_CONFIG,
        ContinentalGuess, ContinentalQuestion,
        question_ids=sync_data.questions, claims_guesses=bool(sync_data.guesses),
    )

    if state.won:
        current_streak = (await state_repo.get_current_streak(user.id, day.date, continent)) + 1
        elapsed = sync_data.guesses[-1].elapsed_seconds if sync_data.guesses else None
        state.points = await state_repo.calc_points(
            state, elapsed_seconds=elapsed, streak=current_streak
        )

    if state.is_game_over:
        await UserRepository(session).update_points(user.id, state)

    await state_repo.update_state(state)
    return await get_state(continent, user, session)


@router.get(
    "/{continent}/state",
    response_model=Union[ContinentalStateResponse, ContinentalEndStateResponse],
)
async def get_state(
    continent: ContinentCode,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
    request: Request = None,
    response: Response = None,
):
    day_repo = ContinentalDayRepository(session)
    day = await day_repo.get_today_day(continent)
    if not day:
        day = await day_repo.generate_new_day(continent)

    target_country = await CountryRepository(session).get(day.country_id)

    if user is None:
        if request is not None and response is not None:
            from utils.guest_session import get_guest_identity
            get_guest_identity(request, response)
        participation, questions = await get_guest_question_history(
            session, request, f"continental:{continent.value}", day.id, ContinentalQuestion,
        )
        guesses_made = participation.guesses_made if participation else 0
        questions_asked = participation.questions_asked if participation else 0
        won = bool(participation and participation.won)
        terminal = won or guesses_made >= CONTINENTAL_CONFIG.max_guesses
        guest_state = ContinentalStateSchema(
            remaining_questions=max(0, CONTINENTAL_CONFIG.max_questions - questions_asked),
            remaining_guesses=max(0, CONTINENTAL_CONFIG.max_guesses - guesses_made),
            questions_asked=questions_asked, guesses_made=guesses_made,
            is_game_over=terminal, won=won, points=0,
        )
        return ContinentalStateResponse(
            user=None, date=str(day.date), state=guest_state,
            questions=[ContinentalQuestionDisplay.model_validate(q, context={"terminal": terminal}) for q in questions],
            guesses=[], country=CountryDisplay.model_validate(target_country) if terminal and target_country else None,
        )

    state_repo = ContinentalStateRepository(session)
    state = await state_repo.get_state(
        user,
        day,
        max_questions=CONTINENTAL_CONFIG.max_questions,
        max_guesses=CONTINENTAL_CONFIG.max_guesses,
    )

    questions_db = await ContinentalQuestionRepository(session).get_user_questions(
        user.id, day.id
    )
    guesses_db = await ContinentalGuessRepository(session).get_user_guesses(user.id, day.id)

    formatted_guesses = format_continental_guesses(
        guesses_db,
        day.country_id,
        target_country.name if target_country else None,
        max_guesses=CONTINENTAL_CONFIG.max_guesses,
    )

    country_display = (
        CountryDisplay.model_validate(target_country)
        if state.is_game_over and target_country
        else None
    )

    return ContinentalStateResponse(
        user=UserDisplay.model_validate(user),
        date=str(day.date),
        state=ContinentalStateSchema.model_validate(state),
        questions=[ContinentalQuestionDisplay.model_validate(q, context={"terminal": state.is_game_over}) for q in questions_db],
        guesses=formatted_guesses,
        country=country_display,
    )


@router.get("/{continent}/countries", response_model=List[CountryDisplay])
async def get_countries(
    continent: ContinentCode,
    session: AsyncSession = Depends(get_db),
):
    countries = await get_continent_countries(continent, session)
    return [CountryDisplay.model_validate(c) for c in countries]


@router.get("/{continent}/reveal", response_model=CountryDisplay)
async def reveal_country(
    continent: ContinentCode,
    request: Request,
    response: Response,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    day = await ContinentalDayRepository(session).get_today_day(continent)
    if not day:
        raise HTTPException(status_code=404, detail="No game today.")

    if user is not None:
        terminal = await session.scalar(
            select(ContinentalState.is_game_over).where(
                ContinentalState.user_id == user.id,
                ContinentalState.day_id == day.id,
            )
        )
    else:
        identity = read_guest_identity(request)
        terminal = identity is not None and await session.scalar(
            select(GuestParticipation.id).where(
                GuestParticipation.guest_id == identity,
                GuestParticipation.mode == f"continental:{continent.value}",
                GuestParticipation.day_id == day.id,
                or_(
                    GuestParticipation.won.is_(True),
                    GuestParticipation.guesses_made >= CONTINENTAL_CONFIG.max_guesses,
                ),
            )
        )
    if not terminal:
        raise HTTPException(status_code=400, detail="Cannot reveal country before game is over.")

    response.headers["Cache-Control"] = "private, no-store"
    target_country = await CountryRepository(session).get(day.country_id)
    if not target_country:
        raise HTTPException(status_code=404, detail="Target country not found.")

    return CountryDisplay.model_validate(target_country)


@router.post(
    "/{continent}/question",
    response_model=Union[ContinentalQuestionDisplay, InvalidContinentalQuestionDisplay],
    dependencies=[Depends(enforce_question_attempt_limit)],
)
async def ask_question(
    continent: ContinentCode,
    question: ContinentalQuestionBase,
    request: Request,
    response: Response,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    user_id = user.id if user else None
    try:
        return await _do_ask_question(continent, question, user, session, request, response)
    except HTTPException:
        await session.rollback()
        raise
    except Exception as exc:
        await session.rollback()
        import logging
        logging.getLogger("countrydle").exception("Could not answer continental question")
        return InvalidContinentalQuestionDisplay(
            id=0, original_question=question.question, valid=False, answer=None,
            user_id=user_id, day_id=0, asked_at=datetime.now(),
            explanation="Could not verify this question right now. Your turn was not deducted.",
        )


async def _do_ask_question(
    continent: ContinentCode,
    question: ContinentalQuestionBase,
    user: User | None,
    session: AsyncSession,
    request: Request,
    response: Response,
):
    started_perf = time.perf_counter()
    evidence: dict = {}
    day_repo = ContinentalDayRepository(session)
    day = await day_repo.get_today_day(continent)
    if not day:
        day = await day_repo.generate_new_day(continent)

    if user is not None:
        await check_question_available(
            session, ContinentalState, user.id, day.id, CONTINENTAL_CONFIG.max_questions,
        )

    question_create, planned_question = await gutils.analyze_and_answer_locally(
        original_question=question.question, day_country=day, user=user, session=session,
        evidence=evidence,
    )
    question_vector = None
    if question_create is None:
        enhanced = gutils.question_enhanced_from_plan(question.question, planned_question)
        if not enhanced.valid:
            question_create = QuestionCreate(
                user_id=user.id if user else None, day_id=day.id,
                original_question=question.question, question=enhanced.question,
                valid=False, answer=None, explanation=enhanced.explanation, context=None,
            )
        else:
            question_create, question_vector = await gutils.ask_question(
                question=enhanced, day_country=day, user=user, session=session,
                evidence=evidence,
            )

    attach_question_timing(question_create, evidence, started_perf)
    if not is_answered(question_create):
        if question_create.valid is False:
            return await record_invalid_question(
                session,
                ContinentalQuestionRepository(session),
                question_create,
                InvalidContinentalQuestionDisplay,
                day_id=day.id,
                user=user,
                request=request,
                response=response,
            )
        return unresolved_question(question_create, InvalidContinentalQuestionDisplay)
    question_create.user_id = user.id if user else None
    question_create.day_id = day.id
    question_create.guest_id = get_guest_identity(request, response) if user is None else None
    map_highlight = question_create.map_highlight
    if map_highlight is None and question_create.valid and question_create.answer in (True, False):
        from schemas.countrydle import MapHighlight
        map_highlight = MapHighlight(
            supported=False,
            note="Couldn't auto-color all matching countries for this question; mark the map manually.",
        )
    if is_direct_name_win_plan(question_create.valid, question_create.answer, planned_question):
        new_question = await ContinentalQuestionRepository(session).create_question(question_create)
        guess_payload = ContinentalGuessBase(
            guess=day.country.name if getattr(day, "country", None) else "",
            country_id=day.country_id,
        )
        auto_guess_display = await make_guess(
            continent=continent,
            guess=guess_payload,
            request=request,
            response=response,
            user=user,
            session=session,
        )
        result = ContinentalQuestionDisplay.model_validate(new_question)
        result.auto_guess = auto_guess_display
        result.map_highlight = map_highlight
        await session.commit()
    else:
        if user is None:
            await record_guest_action(
                session, request, response, f"continental:{continent.value}", day.id,
                question=True, max_questions=CONTINENTAL_CONFIG.max_questions,
            )
        else:
            await consume_question(
                session, ContinentalState, user.id, day.id,
                CONTINENTAL_CONFIG.max_questions, CONTINENTAL_CONFIG.max_guesses,
            )
        new_question = await ContinentalQuestionRepository(session).create_question(question_create)
        result = ContinentalQuestionDisplay.model_validate(new_question)
        result.map_highlight = map_highlight
        await session.commit()
    if question_vector:
        # Indexing is auxiliary: an already committed answer remains successful.
        try:
            await add_question_to_qdrant(
                new_question, question_vector, filter_key="country_id",
                filter_value=day.country_id, collection_name="countries_questions",
            )
        except Exception:
            import logging
            logging.getLogger("countrydle").exception("Could not index accepted continental question")
    return result


@router.post("/{continent}/guess", response_model=ContinentalGuessDisplay)
async def make_guess(
    continent: ContinentCode,
    guess: ContinentalGuessBase,
    request: Request,
    response: Response,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    await CountryRepository(session).validate_guess(guess.country_id, guess.guess, continent.value)
    # Rule 2: Whitelist enforcement
    candidate_name = guess.guess.strip()
    if not is_eligible_candidate(candidate_name, continent):
        mode_title = CONTINENT_TITLE_MAP.get(continent, continent.value.title() + "dle")
        if candidate_name.endswith("?") or any(candidate_name.lower().startswith(w) for w in ("is ", "czy ", "does ", "what ", "which ", "are ", "can ", "has ")):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"'{guess.guess}' looks like a question. Please use the Question input to ask questions, or select an eligible country in {mode_title} to make a guess.",
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Candidate '{guess.guess}' is not an eligible country in {mode_title}.",
        )

    day_repo = ContinentalDayRepository(session)
    day = await day_repo.get_today_day(continent)
    if not day:
        day = await day_repo.generate_new_day(continent)

    target_country = await CountryRepository(session).get(day.country_id)

    # Determine if guess is correct
    is_correct = False
    if guess.country_id is not None and guess.country_id > 0:
        is_correct = (guess.country_id == day.country_id)
    if not is_correct and guess.guess and target_country:
        guessed_clean = guess.guess.strip().lower()
        target_clean = target_country.name.strip().lower()
        official_clean = (target_country.official_name or "").strip().lower()
        is_correct = (guessed_clean == target_clean) or (guessed_clean == official_clean)
        if is_correct:
            guess.country_id = day.country_id

    # Guest player
    if user is None:
        cookie_name = f"guest_continental_{continent.value}"
        guesses_count = await record_guest_action(
            session, request, response, f"continental:{continent.value}", day.id,
            won=is_correct, max_guesses=CONTINENTAL_CONFIG.max_guesses,
        )
        won = is_correct
        is_game_over = is_correct or (guesses_count >= CONTINENTAL_CONFIG.max_guesses)
        token = create_guest_game_token(
            f"continental_{continent.value}", day.id, guesses_count, is_game_over, won
        )
        response.set_cookie(
            cookie_name, token, httponly=True, samesite="lax", max_age=86400 * 2
        )

        guess_create = ContinentalGuessCreate(
            guess=candidate_name,
            country_id=guess.country_id,
            day_id=day.id,
            user_id=None,
            answer=is_correct,
            elapsed_seconds=guess.elapsed_seconds,
        )
        guest_id = get_guest_identity(request, response)
        guess_create.guest_id = guest_id
        saved_guess = await ContinentalGuessRepository(session).add_guess(guess_create)

        hint = enhance_guess_with_hint(
            mode="countrydle",
            guess_record=saved_guess,
            guess_number=guesses_count,
            max_guesses=CONTINENTAL_CONFIG.max_guesses,
            target_id=day.country_id,
            target_name=target_country.name if target_country else None,
        )

        return ContinentalGuessDisplay(
            id=saved_guess.id,
            guess=saved_guess.guess,
            country_id=saved_guess.country_id,
            answer=saved_guess.answer,
            guessed_at=saved_guess.guessed_at,
            elapsed_seconds=saved_guess.elapsed_seconds,
            is_game_over=is_game_over,
            won=won,
            points=0,
            **hint,
        )

    # Authenticated player
    state_repo = ContinentalStateRepository(session)
    state = await state_repo.get_state(
        user,
        day,
        max_questions=CONTINENTAL_CONFIG.max_questions,
        max_guesses=CONTINENTAL_CONFIG.max_guesses,
    )

    # Hold the daily lock until the guess, state and points commit together.
    state = await lock_question_state(session, ContinentalState, user.id, day.id) or state
    current_game_state = db_state_to_game_state(state)
    if not game_rules.can_make_guess(current_game_state):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User has no more guesses left or game is over!",
        )

    guess_num = state.guesses_made + 1

    guess_create = ContinentalGuessCreate(
        guess=guess.guess,
        country_id=guess.country_id,
        day_id=day.id,
        user_id=user.id,
        answer=is_correct,
        elapsed_seconds=guess.elapsed_seconds,
    )
    new_guess = await ContinentalGuessRepository(session).add_guess(guess_create, commit=False)

    state = await state_repo.guess_made(
        state, new_guess, elapsed_seconds=guess.elapsed_seconds, continent=continent, puzzle_date=day.date
    )

    hint = enhance_guess_with_hint(
        mode="countrydle",
        guess_record=new_guess,
        guess_number=guess_num,
        max_guesses=CONTINENTAL_CONFIG.max_guesses,
        target_id=day.country_id,
        target_name=target_country.name if target_country else None,
    )

    return ContinentalGuessDisplay(
        id=new_guess.id,
        guess=new_guess.guess,
        country_id=new_guess.country_id,
        answer=is_correct,
        guessed_at=new_guess.guessed_at or datetime.now(),
        elapsed_seconds=new_guess.elapsed_seconds,
        is_game_over=state.is_game_over,
        won=state.won,
        points=state.points,
        distance_km=hint.get("distance_km"),
        bearing_degrees=hint.get("bearing_degrees"),
        bearing_direction=hint.get("bearing_direction"),
        bearing_arrow=hint.get("bearing_arrow"),
    )

@router.get("/{continent}/leaderboard", response_model=List[LeaderboardEntry])
async def get_leaderboard(
    continent: ContinentCode,
    type: str = Query("monthly", pattern="^(monthly|average)$"),
    session: AsyncSession = Depends(get_db),
):
    state_repo = ContinentalStateRepository(session)
    return await state_repo.get_leaderboard(continent, type=type)


@router.get("/{continent}/history", response_model=List[DayContinentalDisplay])
async def get_history(
    continent: ContinentCode,
    session: AsyncSession = Depends(get_db),
):
    day_repo = ContinentalDayRepository(session)
    days = await day_repo.get_history(continent)
    return [DayContinentalDisplay.model_validate(d) for d in days]
