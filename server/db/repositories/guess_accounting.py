"""Lock and persist accepted guesses for authenticated daily players."""

from datetime import date

from fastapi import HTTPException

from db.repositories.question_accounting import lock_question_state


async def lock_guess_state(
    session, state, *, max_guesses: int | None = None,
    exhausted_detail: str = "No more guesses left or game over!",
):
    """Lock the account's day before checking its remaining attempts.

    Without a configured maximum, the stored remaining count is authoritative.
    """
    state = await lock_question_state(session, type(state), state.user_id, state.day_id) or state
    exhausted = state.remaining_guesses <= 0 if max_guesses is None else state.guesses_made >= max_guesses
    if state.won or state.is_game_over or exhausted:
        raise HTTPException(status_code=400, detail=exhausted_detail)
    return state


async def save_regional_guess(
    state, state_repo, guess_repo, guess, *, max_guesses: int, puzzle_date: date, elapsed_seconds: int | None,
):
    """Commit the guess, daily state and any win score as one regional game transaction."""
    state = await lock_guess_state(state_repo.session, state, max_guesses=max_guesses)
    saved_guess = await guess_repo.add_guess(guess, commit=False)
    state.guesses_made += 1
    state.remaining_guesses = max_guesses - state.guesses_made
    state.won = guess.answer
    state.is_game_over = state.won or state.remaining_guesses == 0

    if state.won:
        streak = (await state_repo.get_current_streak(state.user_id, puzzle_date)) + 1
        state.points = await state_repo.calc_points(state, elapsed_seconds=elapsed_seconds, streak=streak)
    await state_repo.update_state(state)
    return saved_guess, state.guesses_made
