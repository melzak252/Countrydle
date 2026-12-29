from db.models import PowiatdleState
from db.repositories.question_accounting import (
    consume_question, is_answered, record_invalid_question, unresolved_question, require_question_available,
    lock_question_state, claim_guest_questions,
)
import time
from typing import Union, List
from utils.question_timing import attach_question_timing

from fastapi import APIRouter, Depends, HTTPException, Query, status, Request, Response
from utils.guest_session import (
    create_guest_game_token, read_guest_game_token, record_guest_action, link_guest_participation,
)
from utils.question_rate_limit import enforce_question_attempt_limit

from sqlalchemy.ext.asyncio import AsyncSession

from db import get_db
from db.models import User
from db.repositories.powiatdle import (
    PowiatRepository,
    PowiatdleDayRepository,
    PowiatdleStateRepository,
    PowiatdleGuessRepository,
    PowiatdleQuestionRepository,
)
from schemas.powiatdle import (
    PowiatDisplay,
    PowiatdleStateResponse,
    PowiatdleEndStateResponse,
    PowiatdleStateSchema,
    PowiatGuessBase,
    PowiatGuessCreate,
    PowiatGuessDisplay,
    PowiatQuestionBase,
    PowiatQuestionCreate,
    PowiatQuestionDisplay,
    DayPowiatDisplay,
    PowiatdleSyncSchema,
)
from users.utils import get_current_or_guest_user, get_current_user, get_admin_user
import powiatdle.utils as putils
from game_logic import GameConfig, GameRules, GameState, is_direct_name_win_plan, is_valid_synced_game_state
from utils.geo import enhance_guess_with_hint


router = APIRouter(prefix="/powiatdle")
from powiatdle.heraldry import router as heraldry_router, flag_router
from powiatdle.plates_quiz import router as plates_quiz_router
from powiatdle.map_quiz import router as map_quiz_router

router.include_router(heraldry_router)
router.include_router(flag_router)
router.include_router(plates_quiz_router)
router.include_router(map_quiz_router)

POWIATDLE_CONFIG = GameConfig(max_questions=15, max_guesses=3)
game_rules = GameRules(POWIATDLE_CONFIG)


def db_state_to_game_state(db_state) -> GameState:
    return GameState(
        questions_used=db_state.questions_asked,
        guesses_used=db_state.guesses_made,
        is_won=db_state.won,
        is_lost=db_state.is_game_over and not db_state.won,
    )

def format_powiat_guesses(guesses: list, target_powiat_id: int, target_name: str | None = None) -> list[PowiatGuessDisplay]:
    from datetime import datetime
    formatted = []
    for idx, g in enumerate(guesses):
        hint = enhance_guess_with_hint(
            mode="powiatdle",
            guess_record=g,
            guess_number=idx + 1,
            max_guesses=POWIATDLE_CONFIG.max_guesses,
            target_id=target_powiat_id,
            target_name=target_name,
        )
        gd = PowiatGuessDisplay(
            id=int(getattr(g, "id", 0) or 0),
            guess=str(getattr(g, "guess", "") or ""),
            powiat_id=getattr(g, "powiat_id", None) if isinstance(getattr(g, "powiat_id", None), int) else None,
            answer=bool(getattr(g, "answer", False) if isinstance(getattr(g, "answer", False), bool) else False),
            guessed_at=getattr(g, "guessed_at", None) or datetime.now(),
            distance_km=hint.get("distance_km"),
            bearing_degrees=hint.get("bearing_degrees"),
            bearing_direction=hint.get("bearing_direction"),
            bearing_arrow=hint.get("bearing_arrow"),
        )
        formatted.append(gd)
    return formatted


async def normalize_state_limits(state, session: AsyncSession):
    expected_questions = max(0, POWIATDLE_CONFIG.max_questions - state.questions_asked)
    expected_guesses = max(0, POWIATDLE_CONFIG.max_guesses - state.guesses_made)
    if (
        state.remaining_questions != expected_questions
        or state.remaining_guesses != expected_guesses
    ):
        state = await lock_question_state(session, PowiatdleState, state.user_id, state.day_id)
        state.remaining_questions = max(0, POWIATDLE_CONFIG.max_questions - state.questions_asked)
        state.remaining_guesses = max(0, POWIATDLE_CONFIG.max_guesses - state.guesses_made)
        await PowiatdleStateRepository(session).update_state(state)
    return state


@router.post("/sync", response_model=PowiatdleStateResponse)
async def sync_guest_data(
    sync_data: PowiatdleSyncSchema,
    request: Request,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    from datetime import datetime
    
    try:
        game_date = datetime.strptime(sync_data.date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")
        
    day_powiat = await PowiatdleDayRepository(session).get_day_powiat_by_date(game_date)
    if not day_powiat:
        raise HTTPException(status_code=404, detail="Game for this date not found.")

    state = await PowiatdleStateRepository(session).get_state(user, day_powiat)
    if state is None:
        state = await PowiatdleStateRepository(session).create_state(
            user,
            day_powiat,
            max_questions=POWIATDLE_CONFIG.max_questions,
            max_guesses=POWIATDLE_CONFIG.max_guesses,
        )
    state = await lock_question_state(session, PowiatdleState, user.id, day_powiat.id) or state
    
    if state.questions_asked > 0 or state.guesses_made > 0:
        linked = await link_guest_participation(session, request, "powiatdle", day_powiat.id, user.id)
        if linked is not None:
            await session.commit()
        return await get_state(user, session)

    sync_state = getattr(sync_data, "state", None)
    if sync_state is not None and not is_valid_synced_game_state(
        POWIATDLE_CONFIG,
        guesses_made=sync_state.guesses_made,
        remaining_guesses=sync_state.remaining_guesses,
        is_game_over=sync_state.is_game_over,
        won=sync_state.won,
        correct_guesses=[
            guess.powiat_id == day_powiat.powiat_id for guess in sync_data.guesses
        ],
        questions_asked=sync_state.questions_asked,
        remaining_questions=sync_state.remaining_questions,
        synced_questions=len(sync_data.questions),
    ):
        raise HTTPException(status_code=400, detail="Guest game state does not match its saved progress.")

    from db.models import PowiatdleQuestion, PowiatdleGuess
    from db.repositories.question_accounting import claim_guest_guesses
    from utils.guest_session import read_guest_identity
    await claim_guest_questions(
        session, PowiatdleQuestion, state, sync_data.questions, POWIATDLE_CONFIG.max_questions,
    )

    claimed_guess_ids = await claim_guest_guesses(
        session, PowiatdleGuess, user.id, day_powiat.id, read_guest_identity(request), POWIATDLE_CONFIG.max_guesses,
    )
    for guess in sync_data.guesses[len(claimed_guess_ids):]:
        is_correct = False
        if guess.powiat_id:
            is_correct = guess.powiat_id == day_powiat.powiat_id
            
        guess_create = PowiatGuessCreate(
            guess=guess.guess,
            powiat_id=guess.powiat_id,
            day_id=day_powiat.id,
            user_id=user.id,
            answer=is_correct,
        )
        await PowiatdleGuessRepository(session).add_guess(guess_create, commit=False)

    state.remaining_guesses = sync_data.state.remaining_guesses
    state.guesses_made = sync_data.state.guesses_made
    state.is_game_over = sync_data.state.is_game_over
    state.won = sync_data.state.won
    
    if state.won:
        streak = (await PowiatdleStateRepository(session).get_current_streak(user.id, day_powiat.date)) + 1
        elapsed = sync_data.guesses[-1].elapsed_seconds if sync_data.guesses else None
        state.points = await PowiatdleStateRepository(session).calc_points(
            state, elapsed_seconds=elapsed, streak=streak
        )
    if state.questions_asked > 0 or state.guesses_made > 0:
        await link_guest_participation(session, request, "powiatdle", day_powiat.id, user.id)
    await PowiatdleStateRepository(session).update_state(state)
    
    return await get_state(user, session)


@router.get("/history", response_model=List[DayPowiatDisplay])
async def get_history(session: AsyncSession = Depends(get_db)):
    return await PowiatdleDayRepository(session).get_history()


@router.get(
    "/state", response_model=Union[PowiatdleStateResponse, PowiatdleEndStateResponse]
)
async def get_state(
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
    request: Request = None,
    response: Response = None,
):
    day_powiat = await PowiatdleDayRepository(session).get_today_powiat()
    if not day_powiat:
        day_powiat = await PowiatdleDayRepository(session).generate_new_day_powiat()

    if user is None:
        if request is not None and response is not None:
            from utils.guest_session import get_guest_identity
            get_guest_identity(request, response)
        return PowiatdleStateResponse(
            user=None,
            date=str(day_powiat.date),
            state=PowiatdleStateSchema(
                id=0,
                user_id=0,
                day_id=day_powiat.id,
                remaining_questions=POWIATDLE_CONFIG.max_questions,
                remaining_guesses=POWIATDLE_CONFIG.max_guesses,
                questions_asked=0,
                guesses_made=0,
                is_game_over=False,
                won=False,
                points=0,
            ),
            guesses=[],
            questions=[],
            powiat=None,
        )

    state = await PowiatdleStateRepository(session).get_state(user, day_powiat)

    if state is None:
        state = await PowiatdleStateRepository(session).create_state(
            user,
            day_powiat,
            max_questions=POWIATDLE_CONFIG.max_questions,
            max_guesses=POWIATDLE_CONFIG.max_guesses,
        )

    state = await normalize_state_limits(state, session)

    guesses = await PowiatdleGuessRepository(session).get_user_day_guesses(
        user, day_powiat
    )
    questions = await PowiatdleQuestionRepository(session).get_user_day_questions(
        user, day_powiat
    )

    if state.is_game_over:
        powiat = await PowiatRepository(session).get(day_powiat.powiat_id)
        return PowiatdleEndStateResponse(
            user=user,
            date=str(day_powiat.date),
            state=PowiatdleStateSchema.model_validate(state),
            guesses=format_powiat_guesses(guesses, day_powiat.powiat_id, powiat.nazwa if powiat else None),
            questions=questions,
            powiat=powiat,
        )

    questions_display = [
        PowiatQuestionDisplay.model_validate(question)
        for question in questions
    ]

    powiat_rec = await PowiatRepository(session).get(day_powiat.powiat_id)
    return PowiatdleStateResponse(
        user=user,
        date=str(day_powiat.date),
        state=PowiatdleStateSchema.model_validate(state),
        guesses=format_powiat_guesses(guesses, day_powiat.powiat_id, powiat_rec.nazwa if powiat_rec else None),
        questions=questions_display,
        powiat=None,
    )


from schemas.countrydle import LeaderboardEntry


@router.get("/leaderboard", response_model=List[LeaderboardEntry])
async def get_leaderboard(type: str = "monthly", session: AsyncSession = Depends(get_db)):
    return await PowiatdleStateRepository(session).get_leaderboard(type)


@router.get("/powiaty", response_model=List[PowiatDisplay])
async def get_powiaty(
    session: AsyncSession = Depends(get_db),
):
    return await PowiatRepository(session).get_all()


@router.get("/admin/questions")
async def get_admin_questions(
    limit: int | None = Query(None, ge=1, le=200),
    offset: int = Query(0, ge=0),
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    repository = PowiatdleQuestionRepository(session)
    if limit is None:
        return await repository.get_all_questions()
    items = await repository.get_all_questions(limit=limit, offset=offset)
    total = await repository.count_questions()
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.post(
    "/question",
    response_model=PowiatQuestionDisplay,
    dependencies=[Depends(enforce_question_attempt_limit)],
)
async def ask_question(
    question: PowiatQuestionBase,
    request: Request,
    response: Response,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    user_id = user.id if user else None
    try:
        return await _do_ask_question(question, user, session, request, response)
    except HTTPException:
        await session.rollback()
        raise
    except Exception as exc:
        await session.rollback()
        import logging, traceback
        logging.getLogger("countrydle").error("Handled error in powiatdle ask_question: %s\n%s", exc, traceback.format_exc())
        from datetime import datetime
        return PowiatQuestionDisplay(
            id=0,
            original_question=question.question,
            question=question.question,
            valid=False,
            answer=None,
            explanation="This question could not be verified right now. Your attempt was not used.",
            asked_at=datetime.now(),
            user_id=user_id,
            day_id=0,
        )


async def _do_ask_question(
    question: PowiatQuestionBase,
    user: User | None,
    session: AsyncSession,
    request: Request,
    response: Response,
):
    started_perf = time.perf_counter()
    evidence: dict = {}
    day_powiat = await PowiatdleDayRepository(session).get_today_powiat()
    if not day_powiat:
        day_powiat = await PowiatdleDayRepository(session).generate_new_day_powiat()
    if user is not None:
        state = await PowiatdleStateRepository(session).get_state(user, day_powiat)
        require_question_available(state, POWIATDLE_CONFIG.max_questions)

    # End the day/quota read transaction before planner or provider work.
    await session.commit()

    question_create, planned_question = await putils.analyze_and_answer_locally(
        question.question, day_powiat, user, session, evidence=evidence
    )
    question_vector = None
    if question_create is None:
        enhanced = putils.question_enhanced_from_plan(question.question, planned_question)
        if not enhanced.valid:
            question_create = PowiatQuestionCreate(
                user_id=user.id if user else None, day_id=day_powiat.id,
                original_question=question.question, question=enhanced.question,
                valid=False, answer=None, explanation=enhanced.explanation, context=None,
            )
        else:
            question_create, question_vector = await putils.ask_question(
                enhanced, day_powiat, user, session, evidence=evidence
            )

    attach_question_timing(question_create, evidence, started_perf)
    if not is_answered(question_create):
        if question_create.valid is False:
            return await record_invalid_question(
                session,
                PowiatdleQuestionRepository(session),
                question_create,
                PowiatQuestionDisplay,
                day_id=day_powiat.id,
                user=user,
                request=request,
                response=response,
            )
        return unresolved_question(question_create, PowiatQuestionDisplay)
    question_create.user_id = user.id if user else None
    question_create.day_id = day_powiat.id
    map_highlight = question_create.map_highlight
    if map_highlight is None and question_create.valid and question_create.answer in (True, False):
        from schemas.countrydle import MapHighlight
        map_highlight = MapHighlight(
            supported=False,
            note="Couldn't auto-color all matching counties for this question; mark the map manually.",
        )
    if is_direct_name_win_plan(question_create.valid, question_create.answer, planned_question):
        new_question = await PowiatdleQuestionRepository(session).create_question(question_create)
        guess_payload = PowiatGuessBase(
            guess=day_powiat.powiat.nazwa if getattr(day_powiat, "powiat", None) else "",
            powiat_id=day_powiat.powiat_id,
        )
        auto_guess_display = await make_guess(
            guess=guess_payload,
            request=request,
            response=response,
            user=user,
            session=session,
        )
        result = PowiatQuestionDisplay.model_validate(new_question)
        result.auto_guess = auto_guess_display
        result.map_highlight = map_highlight
        await session.commit()
    else:
        if user is None:
            await record_guest_action(
                session, request, response, "powiatdle", day_powiat.id,
                question=True, max_questions=POWIATDLE_CONFIG.max_questions,
            )
        else:
            await consume_question(
                session, PowiatdleState, user.id, day_powiat.id,
                POWIATDLE_CONFIG.max_questions, POWIATDLE_CONFIG.max_guesses,
            )
        new_question = await PowiatdleQuestionRepository(session).create_question(question_create)
        result = PowiatQuestionDisplay.model_validate(new_question)
        result.map_highlight = map_highlight
        await session.commit()
    if question_vector:
        # Indexing is auxiliary: an already committed answer remains successful.
        try:
            from qdrant.utils import add_question_to_qdrant
            await add_question_to_qdrant(
                new_question, question_vector, filter_key="powiat_id",
                filter_value=day_powiat.powiat_id, collection_name="powiaty_questions",
            )
        except Exception:
            import logging
            logging.getLogger("countrydle").exception("Could not index accepted powiatdle question")
    return result


@router.get("/reveal", response_model=PowiatDisplay)
async def reveal_powiat(
    request: Request,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    day_powiat = await PowiatdleDayRepository(session).get_today_powiat()
    if not day_powiat:
        day_powiat = await PowiatdleDayRepository(session).generate_new_day_powiat()
    if not day_powiat:
        raise HTTPException(status_code=404, detail="No game today")
        
    if user is not None:
        state = await PowiatdleStateRepository(session).get_state(user, day_powiat)
        if state and not state.is_game_over:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot reveal powiat before game is over.",
            )
    else:
        cookie = request.cookies.get("guest_powiatdle")
        guest_state = read_guest_game_token(cookie, "powiatdle", day_powiat.id)
        if not guest_state["is_game_over"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot reveal powiat before game is over.",
            )
            
    powiat = await PowiatRepository(session).get(day_powiat.powiat_id)
    return powiat

@router.post("/guess", response_model=PowiatGuessDisplay)
async def make_guess(
    guess: PowiatGuessBase,
    request: Request,
    response: Response,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    day_powiat = await PowiatdleDayRepository(session).get_today_powiat()
    if not day_powiat:
        day_powiat = await PowiatdleDayRepository(session).generate_new_day_powiat()

    from db.repositories.powiatdle import PowiatRepository
    target_powiat = await PowiatRepository(session).get(day_powiat.powiat_id)
    is_correct = False
    if guess.powiat_id:
        is_correct = guess.powiat_id == day_powiat.powiat_id
    if not is_correct and guess.guess and target_powiat:
        is_correct = guess.guess.strip().lower() == target_powiat.nazwa.strip().lower()
        if is_correct:
            guess.powiat_id = day_powiat.powiat_id

    guess_num = 1
    if user is None:
        cookie = request.cookies.get("guest_powiatdle")
        guest_state = read_guest_game_token(cookie, "powiatdle", day_powiat.id)
        guesses_count = guest_state["guesses_count"] + 1
        guess_num = guesses_count
        won = is_correct
        is_game_over = is_correct or (guesses_count >= POWIATDLE_CONFIG.max_guesses)
        token = create_guest_game_token("powiatdle", day_powiat.id, guesses_count, is_game_over, won)
        response.set_cookie("guest_powiatdle", token, httponly=True, samesite="lax", max_age=86400 * 2)

        guess_create = PowiatGuessCreate(
            guess=guess.guess,
            powiat_id=guess.powiat_id,
            day_id=day_powiat.id,
            user_id=None,
            answer=is_correct,
            elapsed_seconds=guess.elapsed_seconds,
        )
        await record_guest_action(session, request, response, "powiatdle", day_powiat.id, won=is_correct)
        saved_guess = await PowiatdleGuessRepository(session).add_guess(guess_create)

        hint = enhance_guess_with_hint(
            mode="powiatdle",
            guess_record=saved_guess,
            guess_number=guess_num,
            max_guesses=POWIATDLE_CONFIG.max_guesses,
            target_id=day_powiat.powiat_id,
            target_name=target_powiat.nazwa if target_powiat else None,
        )

        return PowiatGuessDisplay(
            id=saved_guess.id,
            guess=saved_guess.guess,
            powiat_id=saved_guess.powiat_id,
            answer=saved_guess.answer,
            guessed_at=saved_guess.guessed_at,
            **hint,
        )

    state = await PowiatdleStateRepository(session).get_state(user, day_powiat)
    if state is None:
        state = await PowiatdleStateRepository(session).create_state(
            user, day_powiat,
            max_questions=POWIATDLE_CONFIG.max_questions,
            max_guesses=POWIATDLE_CONFIG.max_guesses,
        )

    current_game_state = db_state_to_game_state(state)
    if not game_rules.can_make_guess(current_game_state):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No more guesses left or game over!",
        )

    guess_create = PowiatGuessCreate(
        guess=guess.guess,
        powiat_id=guess.powiat_id,
        day_id=day_powiat.id,
        user_id=user.id,
        answer=is_correct,
    )

    new_guess = await PowiatdleGuessRepository(session).add_guess(guess_create)

    # Update state
    new_game_state = game_rules.process_guess(current_game_state, is_correct)
    state.remaining_guesses = POWIATDLE_CONFIG.max_guesses - new_game_state.guesses_used
    state.guesses_made += 1
    state.won = new_game_state.is_won
    state.is_game_over = new_game_state.is_game_over

    if state.won:
        streak = (await PowiatdleStateRepository(session).get_current_streak(user.id, day_powiat.date)) + 1
        state.points = await PowiatdleStateRepository(session).calc_points(
            state, elapsed_seconds=guess.elapsed_seconds, streak=streak
        )
    await PowiatdleStateRepository(session).update_state(state)

    hint = enhance_guess_with_hint(
        mode="powiatdle",
        guess_record=new_guess,
        guess_number=state.guesses_made,
        max_guesses=POWIATDLE_CONFIG.max_guesses,
        target_id=day_powiat.powiat_id,
        target_name=target_powiat.nazwa if target_powiat else None,
    )
    from datetime import datetime
    return PowiatGuessDisplay(
        id=int(getattr(new_guess, "id", 0) or 0),
        guess=str(getattr(new_guess, "guess", guess.guess) or guess.guess),
        powiat_id=getattr(new_guess, "powiat_id", guess.powiat_id) if isinstance(getattr(new_guess, "powiat_id", guess.powiat_id), int) else guess.powiat_id,
        answer=is_correct,
        guessed_at=getattr(new_guess, "guessed_at", None) or datetime.now(),
        distance_km=hint.get("distance_km"),
        bearing_degrees=hint.get("bearing_degrees"),
        bearing_direction=hint.get("bearing_direction"),
        bearing_arrow=hint.get("bearing_arrow"),
    )
