from db.models import USStatedleState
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
    get_guest_identity,
)
from utils.question_rate_limit import enforce_question_attempt_limit

from sqlalchemy.ext.asyncio import AsyncSession

from db import get_db
from db.models import User
from db.repositories.us_statedle import (
    USStatedleDayRepository,
    USStatedleStateRepository,
    USStatedleGuessRepository,
    USStatedleQuestionRepository,
)
from db.repositories.us_state import USStateRepository
from schemas.us_statedle import (
    USStateDisplay,
    USStatedleStateResponse,
    USStatedleEndStateResponse,
    USStatedleStateSchema,
    USStateGuessBase,
    USStateGuessCreate,
    USStateGuessDisplay,
    USStateQuestionBase,
    USStateQuestionCreate,
    USStateQuestionDisplay,
    DayUSStateDisplay,
    USStatedleSyncSchema,
)
from users.utils import get_current_or_guest_user, get_current_user, get_admin_user
import us_statedle.utils as uutils
from game_logic import GameConfig, GameRules, GameState, is_direct_name_win_plan, is_valid_synced_game_state
from utils.geo import enhance_guess_with_hint


router = APIRouter(prefix="/us_statedle")

USSTATEDLE_CONFIG = GameConfig(max_questions=8, max_guesses=3)
game_rules = GameRules(USSTATEDLE_CONFIG)


def db_state_to_game_state(db_state) -> GameState:
    return GameState(
        questions_used=db_state.questions_asked,
        guesses_used=db_state.guesses_made,
        is_won=db_state.won,
        is_lost=db_state.is_game_over and not db_state.won,
    )

def format_us_state_guesses(guesses: list, target_state_id: int, target_name: str | None = None) -> list[USStateGuessDisplay]:
    from datetime import datetime
    formatted = []
    for idx, g in enumerate(guesses):
        hint = enhance_guess_with_hint(
            mode="us_statedle",
            guess_record=g,
            guess_number=idx + 1,
            max_guesses=USSTATEDLE_CONFIG.max_guesses,
            target_id=target_state_id,
            target_name=target_name,
        )
        gd = USStateGuessDisplay(
            id=int(getattr(g, "id", 0) or 0),
            guess=str(getattr(g, "guess", "") or ""),
            us_state_id=getattr(g, "us_state_id", None) if isinstance(getattr(g, "us_state_id", None), int) else None,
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
    expected_questions = max(0, USSTATEDLE_CONFIG.max_questions - state.questions_asked)
    expected_guesses = max(0, USSTATEDLE_CONFIG.max_guesses - state.guesses_made)
    if (
        state.remaining_questions != expected_questions
        or state.remaining_guesses != expected_guesses
    ):
        state = await lock_question_state(session, USStatedleState, state.user_id, state.day_id)
        state.remaining_questions = max(0, USSTATEDLE_CONFIG.max_questions - state.questions_asked)
        state.remaining_guesses = max(0, USSTATEDLE_CONFIG.max_guesses - state.guesses_made)
        await USStatedleStateRepository(session).update_state(state)
    return state


@router.post("/sync", response_model=USStatedleStateResponse)
async def sync_guest_data(
    sync_data: USStatedleSyncSchema,
    request: Request,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    from datetime import datetime
    
    try:
        game_date = datetime.strptime(sync_data.date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")
        
    day_state = await USStatedleDayRepository(session).get_day_us_state_by_date(game_date)
    if not day_state:
        raise HTTPException(status_code=404, detail="Game for this date not found.")

    state = await USStatedleStateRepository(session).get_state(user, day_state)
    if state is None:
        state = await USStatedleStateRepository(session).create_state(
            user,
            day_state,
            max_questions=USSTATEDLE_CONFIG.max_questions,
            max_guesses=USSTATEDLE_CONFIG.max_guesses,
        )
    state = await lock_question_state(session, USStatedleState, user.id, day_state.id) or state
    
    if state.questions_asked > 0 or state.guesses_made > 0:
        linked = await link_guest_participation(session, request, "us_statedle", day_state.id, user.id)
        if linked is not None:
            await session.commit()
        return await get_state(user, session)

    sync_state = getattr(sync_data, "state", None)
    if sync_state is not None and not is_valid_synced_game_state(
        USSTATEDLE_CONFIG,
        guesses_made=sync_state.guesses_made,
        remaining_guesses=sync_state.remaining_guesses,
        is_game_over=sync_state.is_game_over,
        won=sync_state.won,
        correct_guesses=[
            guess.us_state_id == day_state.us_state_id for guess in sync_data.guesses
        ],
        questions_asked=sync_state.questions_asked,
        remaining_questions=sync_state.remaining_questions,
        synced_questions=len(sync_data.questions),
    ):
        raise HTTPException(status_code=400, detail="Guest game state does not match its saved progress.")

    from db.models import USStatedleQuestion, USStatedleGuess
    from db.repositories.question_accounting import claim_guest_guesses
    from utils.guest_session import read_guest_identity
    await claim_guest_questions(
        session, USStatedleQuestion, state, sync_data.questions, USSTATEDLE_CONFIG.max_questions,
    )

    claimed_guess_ids = await claim_guest_guesses(
        session, USStatedleGuess, user.id, day_state.id, read_guest_identity(request), USSTATEDLE_CONFIG.max_guesses,
    )
    for guess in sync_data.guesses[len(claimed_guess_ids):]:
        is_correct = False
        if guess.us_state_id:
            is_correct = guess.us_state_id == day_state.us_state_id
            
        guess_create = USStateGuessCreate(
            guess=guess.guess,
            us_state_id=guess.us_state_id,
            day_id=day_state.id,
            user_id=user.id,
            answer=is_correct,
        )
        await USStatedleGuessRepository(session).add_guess(guess_create, commit=False)

    state.remaining_guesses = sync_data.state.remaining_guesses
    state.guesses_made = sync_data.state.guesses_made
    state.is_game_over = sync_data.state.is_game_over
    state.won = sync_data.state.won
    
    if state.won:
        streak = (await USStatedleStateRepository(session).get_current_streak(user.id, day_state.date)) + 1
        elapsed = sync_data.guesses[-1].elapsed_seconds if sync_data.guesses else None
        state.points = await USStatedleStateRepository(session).calc_points(
            state, elapsed_seconds=elapsed, streak=streak
        )
    if state.questions_asked > 0 or state.guesses_made > 0:
        await link_guest_participation(session, request, "us_statedle", day_state.id, user.id)
    await USStatedleStateRepository(session).update_state(state)
    
    return await get_state(user, session)


@router.get("/history", response_model=List[DayUSStateDisplay])
async def get_history(session: AsyncSession = Depends(get_db)):
    return await USStatedleDayRepository(session).get_history()


@router.get(
    "/state", response_model=Union[USStatedleStateResponse, USStatedleEndStateResponse]
)
async def get_state(
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
    request: Request = None,
    response: Response = None,
):
    day_state = await USStatedleDayRepository(session).get_today_us_state()
    if not day_state:
        day_state = await USStatedleDayRepository(session).generate_new_day_us_state()

    if user is None:
        if request is not None and response is not None:
            from utils.guest_session import get_guest_identity
            get_guest_identity(request, response)
        return USStatedleStateResponse(
            user=None,
            date=str(day_state.date),
            state=USStatedleStateSchema(
                id=0,
                user_id=0,
                day_id=day_state.id,
                remaining_questions=USSTATEDLE_CONFIG.max_questions,
                remaining_guesses=USSTATEDLE_CONFIG.max_guesses,
                questions_asked=0,
                guesses_made=0,
                is_game_over=False,
                won=False,
                points=0,
            ),
            guesses=[],
            questions=[],
            us_state=None,
        )

    state = await USStatedleStateRepository(session).get_state(user, day_state)

    if state is None:
        state = await USStatedleStateRepository(session).create_state(
            user,
            day_state,
            max_questions=USSTATEDLE_CONFIG.max_questions,
            max_guesses=USSTATEDLE_CONFIG.max_guesses,
        )

    state = await normalize_state_limits(state, session)

    guesses = await USStatedleGuessRepository(session).get_user_day_guesses(
        user, day_state
    )
    questions = await USStatedleQuestionRepository(session).get_user_day_questions(
        user, day_state
    )

    if state.is_game_over:
        us_state = await USStateRepository(session).get(day_state.us_state_id)
        return USStatedleEndStateResponse(
            user=user,
            date=str(day_state.date),
            state=USStatedleStateSchema.model_validate(state),
            guesses=format_us_state_guesses(guesses, day_state.us_state_id, us_state.name if us_state else None),
            questions=questions,
            us_state=us_state,
        )

    questions_display = [
        USStateQuestionDisplay.model_validate(question)
        for question in questions
    ]

    us_state_rec = await USStateRepository(session).get(day_state.us_state_id)
    return USStatedleStateResponse(
        user=user,
        date=str(day_state.date),
        state=USStatedleStateSchema.model_validate(state),
        guesses=format_us_state_guesses(guesses, day_state.us_state_id, us_state_rec.name if us_state_rec else None),
        questions=questions_display,
        us_state=None,
    )


from schemas.countrydle import LeaderboardEntry


@router.get("/leaderboard", response_model=List[LeaderboardEntry])
async def get_leaderboard(type: str = "monthly", session: AsyncSession = Depends(get_db)):
    return await USStatedleStateRepository(session).get_leaderboard(type)


@router.get("/states", response_model=List[USStateDisplay])
async def get_us_states(
    session: AsyncSession = Depends(get_db),
):
    return await USStateRepository(session).get_all()


@router.get("/admin/questions")
async def get_admin_questions(
    limit: int | None = Query(None, ge=1, le=200),
    offset: int = Query(0, ge=0),
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    repository = USStatedleQuestionRepository(session)
    if limit is None:
        return await repository.get_all_questions()
    items = await repository.get_all_questions(limit=limit, offset=offset)
    total = await repository.count_questions()
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.post(
    "/question",
    response_model=USStateQuestionDisplay,
    dependencies=[Depends(enforce_question_attempt_limit)],
)
async def ask_question(
    question: USStateQuestionBase,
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
        logging.getLogger("countrydle").error("Handled error in us_statedle ask_question: %s\n%s", exc, traceback.format_exc())
        from datetime import datetime
        return USStateQuestionDisplay(
            id=0,
            original_question=question.question,
            question=question.question,
            valid=False,
            answer=None,
            explanation="Could not verify this question right now. Your turn was not deducted.",
            asked_at=datetime.now(),
            user_id=user_id,
            day_id=0,
        )


async def _do_ask_question(
    question: USStateQuestionBase,
    user: User | None,
    session: AsyncSession,
    request: Request,
    response: Response,
):
    started_perf = time.perf_counter()
    evidence: dict = {}
    day_state = await USStatedleDayRepository(session).get_today_us_state()
    if not day_state:
        day_state = await USStatedleDayRepository(session).generate_new_day_us_state()
    if user is not None:
        state = await USStatedleStateRepository(session).get_state(user, day_state)
        require_question_available(state, USSTATEDLE_CONFIG.max_questions)

    # End the day/quota read transaction before planner or provider work.
    await session.commit()

    question_create, planned_question = await uutils.analyze_and_answer_locally(
        question.question, day_state, user, session, evidence=evidence
    )
    question_vector = None
    if question_create is None:
        enhanced = uutils.question_enhanced_from_plan(question.question, planned_question)
        if not enhanced.valid:
            question_create = USStateQuestionCreate(
                user_id=user.id if user else None, day_id=day_state.id,
                original_question=question.question, question=enhanced.question,
                valid=False, answer=None, explanation=enhanced.explanation, context=None,
            )
        else:
            question_create, question_vector = await uutils.ask_question(
                enhanced, day_state, user, session, evidence=evidence
            )

    attach_question_timing(question_create, evidence, started_perf)
    if not is_answered(question_create):
        if question_create.valid is False:
            return await record_invalid_question(
                session,
                USStatedleQuestionRepository(session),
                question_create,
                USStateQuestionDisplay,
                day_id=day_state.id,
                user=user,
                request=request,
                response=response,
            )
        return unresolved_question(question_create, USStateQuestionDisplay)
    question_create.user_id = user.id if user else None
    question_create.guest_id = get_guest_identity(request, response) if user is None else None
    question_create.day_id = day_state.id
    map_highlight = question_create.map_highlight
    if map_highlight is None and question_create.valid and question_create.answer in (True, False):
        from schemas.countrydle import MapHighlight
        map_highlight = MapHighlight(
            supported=False,
            note="Couldn't auto-color all matching states for this question; mark the map manually.",
        )
    if is_direct_name_win_plan(question_create.valid, question_create.answer, planned_question):
        new_question = await USStatedleQuestionRepository(session).create_question(question_create)
        guess_payload = USStateGuessBase(
            guess=day_state.us_state.name if getattr(day_state, "us_state", None) else "",
            us_state_id=day_state.us_state_id,
        )
        auto_guess_display = await make_guess(
            guess=guess_payload,
            request=request,
            response=response,
            user=user,
            session=session,
        )
        result = USStateQuestionDisplay.model_validate(new_question)
        result.auto_guess = auto_guess_display
        result.map_highlight = map_highlight
        await session.commit()
    else:
        if user is None:
            await record_guest_action(
                session, request, response, "us_statedle", day_state.id,
                question=True, max_questions=USSTATEDLE_CONFIG.max_questions,
            )
        else:
            await consume_question(
                session, USStatedleState, user.id, day_state.id,
                USSTATEDLE_CONFIG.max_questions, USSTATEDLE_CONFIG.max_guesses,
            )
        new_question = await USStatedleQuestionRepository(session).create_question(question_create)
        result = USStateQuestionDisplay.model_validate(new_question)
        result.map_highlight = map_highlight
        await session.commit()
    if question_vector:
        # Indexing is auxiliary: an already committed answer remains successful.
        try:
            from qdrant.utils import add_question_to_qdrant
            await add_question_to_qdrant(
                new_question, question_vector, filter_key="us_state_id",
                filter_value=day_state.us_state_id, collection_name="us_states_questions",
            )
        except Exception:
            import logging
            logging.getLogger("countrydle").exception("Could not index accepted us_statedle question")
    return result


@router.get("/reveal", response_model=USStateDisplay)
async def reveal_us_state(
    request: Request,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    day_state = await USStatedleDayRepository(session).get_today_us_state()
    if not day_state:
        day_state = await USStatedleDayRepository(session).generate_new_day_us_state()
    if not day_state:
        raise HTTPException(status_code=404, detail="No game today")
        
    if user is not None:
        state = await USStatedleStateRepository(session).get_state(user, day_state)
        if state and not state.is_game_over:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot reveal state before game is over.",
            )
    else:
        cookie = request.cookies.get("guest_us_statedle")
        guest_state = read_guest_game_token(cookie, "us_statedle", day_state.id)
        if not guest_state["is_game_over"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot reveal state before game is over.",
            )
            
    us_state = await USStateRepository(session).get(day_state.us_state_id)
    return us_state

@router.post("/guess", response_model=USStateGuessDisplay)
async def make_guess(
    guess: USStateGuessBase,
    request: Request,
    response: Response,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    day_state = await USStatedleDayRepository(session).get_today_us_state()
    if not day_state:
        day_state = await USStatedleDayRepository(session).generate_new_day_us_state()
    
    from db.repositories.us_state import USStateRepository
    target_state = await USStateRepository(session).get(day_state.us_state_id)

    is_correct = False
    if guess.us_state_id:
        is_correct = guess.us_state_id == day_state.us_state_id
    if not is_correct and guess.guess and target_state:
        is_correct = guess.guess.strip().lower() == target_state.name.strip().lower()
        if is_correct:
            guess.us_state_id = day_state.us_state_id

    guess_num = 1
    if user is None:
        cookie = request.cookies.get("guest_us_statedle")
        guest_state = read_guest_game_token(cookie, "us_statedle", day_state.id)
        guesses_count = guest_state["guesses_count"] + 1
        guess_num = guesses_count
        won = is_correct
        is_game_over = is_correct or (guesses_count >= USSTATEDLE_CONFIG.max_guesses)
        token = create_guest_game_token("us_statedle", day_state.id, guesses_count, is_game_over, won)
        response.set_cookie("guest_us_statedle", token, httponly=True, samesite="lax", max_age=86400 * 2)

        guest_id = get_guest_identity(request, response)
        guess_create = USStateGuessCreate(
            guess=guess.guess,
            us_state_id=guess.us_state_id,
            day_id=day_state.id,
            user_id=None,
            guest_id=guest_id,
            answer=is_correct,
            elapsed_seconds=guess.elapsed_seconds,
        )
        await record_guest_action(session, request, response, "us_statedle", day_state.id, won=is_correct)
        saved_guess = await USStatedleGuessRepository(session).add_guess(guess_create)

        hint = enhance_guess_with_hint(
            mode="us_statedle",
            guess_record=saved_guess,
            guess_number=guess_num,
            max_guesses=USSTATEDLE_CONFIG.max_guesses,
            target_id=day_state.us_state_id,
            target_name=target_state.name if target_state else None,
        )

        return USStateGuessDisplay(
            id=saved_guess.id,
            guess=saved_guess.guess,
            us_state_id=saved_guess.us_state_id,
            answer=saved_guess.answer,
            guessed_at=saved_guess.guessed_at,
            **hint,
        )
    state = await USStatedleStateRepository(session).get_state(user, day_state)
    if state is None:
        state = await USStatedleStateRepository(session).create_state(
            user, day_state,
            max_questions=USSTATEDLE_CONFIG.max_questions,
            max_guesses=USSTATEDLE_CONFIG.max_guesses,
        )

    current_game_state = db_state_to_game_state(state)
    if not game_rules.can_make_guess(current_game_state):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No more guesses left or game over!",
        )
    guess_create = USStateGuessCreate(
        guess=guess.guess,
        us_state_id=guess.us_state_id,
        day_id=day_state.id,
        user_id=user.id,
        answer=is_correct,
    )

    new_guess = await USStatedleGuessRepository(session).add_guess(guess_create)

    # Update state
    new_game_state = game_rules.process_guess(current_game_state, is_correct)
    state.remaining_guesses = (
        USSTATEDLE_CONFIG.max_guesses - new_game_state.guesses_used
    )
    state.guesses_made += 1
    state.won = new_game_state.is_won
    state.is_game_over = new_game_state.is_game_over

    if state.won:
        streak = (await USStatedleStateRepository(session).get_current_streak(user.id, day_state.date)) + 1
        state.points = await USStatedleStateRepository(session).calc_points(
            state, elapsed_seconds=guess.elapsed_seconds, streak=streak
        )
    await USStatedleStateRepository(session).update_state(state)

    hint = enhance_guess_with_hint(
        mode="us_statedle",
        guess_record=new_guess,
        guess_number=state.guesses_made,
        max_guesses=USSTATEDLE_CONFIG.max_guesses,
        target_id=day_state.us_state_id,
        target_name=target_state.name if target_state else None,
    )
    from datetime import datetime
    return USStateGuessDisplay(
        id=int(getattr(new_guess, "id", 0) or 0),
        guess=str(getattr(new_guess, "guess", guess.guess) or guess.guess),
        us_state_id=getattr(new_guess, "us_state_id", guess.us_state_id) if isinstance(getattr(new_guess, "us_state_id", guess.us_state_id), int) else guess.us_state_id,
        answer=is_correct,
        guessed_at=getattr(new_guess, "guessed_at", None) or datetime.now(),
        distance_km=hint.get("distance_km"),
        bearing_degrees=hint.get("bearing_degrees"),
        bearing_direction=hint.get("bearing_direction"),
        bearing_arrow=hint.get("bearing_arrow"),
    )
