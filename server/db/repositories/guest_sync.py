"""Reconcile recorded guest games with authenticated daily game state."""

from datetime import UTC, date, datetime

from fastapi import HTTPException
from sqlalchemy import and_, or_, select, update

from db.models.guest_participation import GuestParticipation
from db.repositories.question_accounting import lock_question_state
from utils.guest_session import link_guest_participation, read_guest_identity


def parse_guest_sync_date(value: str) -> date:
    try:
        game_date = datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")
    # Targets are generated days ahead; an unopened puzzle must look nonexistent.
    if game_date > datetime.now(UTC).date():
        raise HTTPException(status_code=404, detail="Game for this date not found.")
    return game_date


async def reconcile_guest_progress(
    session, request, state, mode, config, guess_model, question_model, *, question_ids=(), claims_guesses,
):
    """Return the locked state for mode-specific finalization, or None if account progress wins."""
    state = await lock_question_state(session, type(state), state.user_id, state.day_id) or state
    if state.questions_asked > 0 or state.guesses_made > 0:
        linked = await link_guest_participation(session, request, mode, state.day_id, state.user_id)
        if linked is not None:
            await session.commit()
        return None

    await claim_guest_progress(
        session, request, state, mode, config, guess_model, question_model,
        question_ids=question_ids, claims_guesses=claims_guesses,
    )
    return state


async def claim_guest_progress(
    session, request, state, mode, config, guess_model, question_model, *, question_ids=(), claims_guesses,
):
    """Import this browser's recorded game into a locked, unplayed account state.

    Counters and outcome come only from the participation the server recorded while
    the guest played. The submitted snapshot can select question rows that predate or
    lack a guest identity, but can never create progress.
    """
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
