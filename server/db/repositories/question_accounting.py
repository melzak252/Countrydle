"""Daily question acceptance and its short, cross-worker finalization transaction."""
import hashlib
from datetime import UTC, date, datetime

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select, update

from db.models.guest_participation import GuestParticipation


def is_answered(question) -> bool:
    return question.valid is True and type(question.answer) is bool


def unresolved_question(question, display):
    return display.model_validate({
        **question.model_dump(),
        "id": 0,
        "asked_at": datetime.now(),
        "valid": False,
        "answer": None,
        "explanation": question.explanation or "Could not verify this question. Your turn was not deducted.",
    })


async def record_invalid_question(
    session,
    repository,
    question_create,
    display,
    *,
    day_id: int,
    user,
    request=None,
    response=None,
):
    """Persist a rejected/invalid question for admin visibility & player reporting without deducting a turn."""
    if getattr(question_create, "valid", None) is not False:
        return unresolved_question(question_create, display)

    question_create.user_id = user.id if user else None
    question_create.day_id = day_id
    question_create.valid = False
    question_create.answer = None
    if hasattr(question_create, "guest_id"):
        if user is None and request is not None and response is not None:
            from utils.guest_session import get_guest_identity

            question_create.guest_id = get_guest_identity(request, response)
        elif user is not None:
            question_create.guest_id = None
    if not getattr(question_create, "context", None):
        question_create.context = "local_planner:invalid"
    if not getattr(question_create, "explanation", None):
        question_create.explanation = "Invalid question."

    saved = await repository.create_question(question_create)
    await session.commit()
    return display.model_validate(saved)


async def lock_question_state(session, model, user_id, day_id):
    # State tables predate unique user/day constraints. Lock the logical key even
    # when there is no row yet, using the same PostgreSQL pattern as friend matches.
    key = f"daily-question:{model.__tablename__}:{user_id}:{day_id}"
    lock_id = int.from_bytes(hashlib.sha256(key.encode()).digest()[:8], "big", signed=True)
    await session.execute(select(func.pg_advisory_xact_lock(lock_id)))
    return await session.scalar(
        select(model).where(model.user_id == user_id, model.day_id == day_id)
        .order_by(model.id).limit(1).with_for_update().execution_options(populate_existing=True)
    )


def require_question_available(state, max_questions):
    if max_questions is not None and state is not None and (
        state.is_game_over or state.questions_asked >= max_questions
    ):
        raise HTTPException(status_code=400, detail="No more questions left or game over!")


async def check_question_available(session, model, user_id, day_id, max_questions):
    state = await session.scalar(
        select(model).where(model.user_id == user_id, model.day_id == day_id).order_by(model.id).limit(1)
    )
    require_question_available(state, max_questions)


async def consume_question(session, model, user_id, day_id, max_questions, max_guesses):
    """Stage one accepted answer; the route commits it with the question or rolls both back."""
    state = await lock_question_state(session, model, user_id, day_id)
    require_question_available(state, max_questions)
    if state is None:
        values = dict(user_id=user_id, day_id=day_id, questions_asked=0,
                      guesses_made=0, remaining_guesses=max_guesses, is_game_over=False, won=False)
        if max_questions is not None:
            values["remaining_questions"] = max_questions
        state = model(**values)
        session.add(state)
    state.questions_asked += 1
    if max_questions is not None:
        state.remaining_questions = max_questions - state.questions_asked
    await session.flush()
    return state


def parse_guest_sync_date(value: str) -> date:
    try:
        game_date = datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")
    # Targets are generated days ahead; an unopened puzzle must look nonexistent.
    if game_date > datetime.now(UTC).date():
        raise HTTPException(status_code=404, detail="Game for this date not found.")
    return game_date


async def claim_guest_progress(
    session, request, state, mode, config, guess_model, question_model, *, question_ids=(), claims_guesses,
):
    """Import this browser's recorded game into a locked, unplayed account state.

    Counters and outcome come only from the participation the server recorded while
    the guest played. The submitted snapshot can select question rows that predate or
    lack a guest identity, but can never create progress.
    """
    from utils.guest_session import read_guest_identity

    identity = read_guest_identity(request)
    participation = None
    if identity is not None:
        participation = await session.scalar(
            select(GuestParticipation).where(
                GuestParticipation.guest_id == identity,
                GuestParticipation.mode == mode,
                GuestParticipation.day_id == state.day_id,
                or_(GuestParticipation.user_id.is_(None), GuestParticipation.user_id == state.user_id),
            ).with_for_update().execution_options(populate_existing=True)
        )
    if participation is None or not (participation.questions_asked or participation.guesses_made):
        if claims_guesses or question_ids:
            raise HTTPException(status_code=400, detail="Guest game state does not match its saved progress.")
        return

    participation.user_id = state.user_id
    for model, ids in ((guess_model, ()), (question_model, question_ids)):
        owned = []
        if hasattr(model, "guest_id"):
            owned.append(model.guest_id == identity)
        if ids:
            selected = model.id.in_(ids)
            owned.append(and_(selected, model.guest_id.is_(None)) if owned else selected)
        if not owned:
            continue
        filters = [model.day_id == state.day_id, model.user_id.is_(None), or_(*owned)]
        if model is question_model:
            filters += [model.valid.is_(True), model.answer.is_not(None)]
        await session.execute(
            update(model).where(*filters).values(user_id=state.user_id)
            .execution_options(synchronize_session=False)
        )

    questions_asked = participation.questions_asked
    if config.max_questions:
        questions_asked = min(questions_asked, config.max_questions)
        state.remaining_questions = config.max_questions - questions_asked
    state.questions_asked = max(state.questions_asked, questions_asked)
    state.guesses_made = min(participation.guesses_made, config.max_guesses)
    state.remaining_guesses = config.max_guesses - state.guesses_made
    state.won = participation.won
    state.is_game_over = state.won or state.remaining_guesses == 0
    await session.flush()
