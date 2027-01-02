"""FastAPI routes for Atlas Link (/atlas-link)."""

from __future__ import annotations

from datetime import date, datetime, timezone
import logging
import secrets
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from atlas_link.engine import (
    AtlasLinkConfigurationError,
    CATEGORY_SLOTS,
    MAX_CLICKS,
    _empty_slots,
    build_postgame_reveal,
    build_target_dossier,
    evaluate_turn,
    generate_atlas_link_token,
    get_atlas_link_index,
    replay_state,
    select_target_country_id,
    verify_atlas_link_token,
)
from db import get_db
from db.models import User
from schemas.atlas_link import (
    AtlasLinkDifficulty,
    AtlasLinkGiveUpRequest,
    AtlasLinkGuessRecord,
    AtlasLinkGuessRequest,
    AtlasLinkGuessResponse,
    AtlasLinkSessionResponse,
)
from users.utils import get_current_or_guest_user
from utils.guest_session import get_guest_identity

logger = logging.getLogger("countrydle.atlas_link")

router = APIRouter(prefix="/atlas-link", tags=["atlas-link"])


async def _record_daily_completion(
    session: AsyncSession,
    *,
    seed: str,
    mode: str,
    request: Request,
    response: Response,
    user: Optional[User],
    won: bool,
    points: int,
    guesses_used: int,
    elapsed_seconds: Optional[int],
) -> None:
    if mode != "daily" or not seed.startswith("daily-"):
        return
    try:
        record_date = date.fromisoformat(seed[len("daily-") : len("daily-") + 10])
        from stats.service import record_mode_result

        user_id = user.id if user is not None else None
        guest_id = None if user is not None else get_guest_identity(request, response)
        await record_mode_result(
            session,
            mode="atlas_link",
            record_date=record_date,
            user_id=user_id,
            guest_id=guest_id,
            completed=True,
            won=won,
            points=points,
            guesses_used=guesses_used,
            elapsed_seconds=elapsed_seconds,
        )
    except Exception as exc:
        logger.warning("Could not record atlas_link daily result: %s", exc)
        try:
            await session.rollback()
        except Exception:
            pass


@router.get("/session", response_model=AtlasLinkSessionResponse)
async def get_session(
    mode: Literal["daily", "endless"] = Query("daily"),
    difficulty: AtlasLinkDifficulty = Query("normal"),
    seed: Optional[str] = Query(None, max_length=64),
):
    """Initialize a daily or endless Atlas Link session without leaking the target."""
    index = get_atlas_link_index()
    today_str = datetime.now(timezone.utc).date().isoformat()
    if mode == "daily":
        effective_difficulty: AtlasLinkDifficulty = "normal"
        effective_seed = f"daily-{today_str}"
    else:
        effective_difficulty = difficulty
        cleaned = (seed or "").strip()
        effective_seed = cleaned if cleaned else f"endless-{secrets.token_hex(4)}"

    try:
        target_id = select_target_country_id(index, effective_seed, mode=mode)
        token = generate_atlas_link_token(
            seed=effective_seed,
            mode=mode,
            target_id=target_id,
            max_clicks=MAX_CLICKS,
            difficulty=effective_difficulty,
        )
    except AtlasLinkConfigurationError as exc:
        logger.error("%s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Atlas Link is unavailable.",
        ) from exc
    return AtlasLinkSessionResponse(
        token=token,
        seed=effective_seed,
        mode=mode,
        difficulty=effective_difficulty,
        date=today_str,
        max_clicks=MAX_CLICKS,
        categories=_empty_slots(),
        countries=index.country_options,
    )


@router.post("/guess", response_model=AtlasLinkGuessResponse)
async def submit_guess(
    body: AtlasLinkGuessRequest,
    request: Request,
    response: Response,
    user: Optional[User] = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    """Evaluate a map click or typed country guess for Atlas Link."""
    payload = verify_atlas_link_token(body.token)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid Atlas Link session token.",
        )

    index = get_atlas_link_index()
    if payload.target_id not in index.countries:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target country not found.",
        )

    try:
        (
            record,
            categories,
            is_game_over,
            won,
            points,
            flag_clue_used,
            candidate_countries,
        ) = evaluate_turn(
            index,
            payload.target_id,
            body.previous_guesses,
            body.guess,
            max_clicks=payload.max_clicks,
            seed=payload.seed,
            difficulty=payload.difficulty,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    target_country = (
        build_target_dossier(index, payload.target_id) if is_game_over else None
    )
    final_candidates: list[str] = []
    reveal_steps = []
    if is_game_over:
        final_candidates, reveal_steps = build_postgame_reveal(
            index,
            payload.target_id,
            [*body.previous_guesses, body.guess],
            max_clicks=payload.max_clicks,
            seed=payload.seed,
            difficulty=payload.difficulty,
        )

    if is_game_over:
        await _record_daily_completion(
            session,
            seed=payload.seed,
            mode=payload.mode,
            request=request,
            response=response,
            user=user,
            won=won,
            points=points,
            guesses_used=record.click_number,
            elapsed_seconds=body.elapsed_seconds,
        )

    return AtlasLinkGuessResponse(
        correct=record.correct,
        click_number=record.click_number,
        clicks_remaining=max(0, payload.max_clicks - record.click_number),
        is_game_over=is_game_over,
        won=won,
        points=points,
        record=record,
        categories=categories,
        flag_clue_used=flag_clue_used,
        candidate_countries=candidate_countries,
        final_candidates=final_candidates,
        reveal_steps=reveal_steps,
        target_country=target_country,
    )


@router.post("/give-up", response_model=AtlasLinkGuessResponse)
async def give_up(
    body: AtlasLinkGiveUpRequest,
    request: Request,
    response: Response,
    user: Optional[User] = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    """Concede the active Atlas Link round and reveal the target country dossier."""
    payload = verify_atlas_link_token(body.token)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid Atlas Link session token.",
        )

    index = get_atlas_link_index()
    if payload.target_id not in index.countries:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target country not found.",
        )

    _, _, _, guessed_ids, flag_used, already_won, slots = replay_state(
        index,
        payload.target_id,
        body.previous_guesses,
        max_clicks=payload.max_clicks,
        seed=payload.seed,
        difficulty=payload.difficulty,
    )
    if already_won:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Game is already won.",
        )
    ordered_slots = [slots[cat_id] for cat_id, _ in CATEGORY_SLOTS]
    dossier = build_target_dossier(index, payload.target_id)
    clicks_used = len(guessed_ids)
    final_candidates, reveal_steps = build_postgame_reveal(
        index,
        payload.target_id,
        body.previous_guesses,
        max_clicks=payload.max_clicks,
        seed=payload.seed,
        difficulty=payload.difficulty,
    )

    await _record_daily_completion(
        session,
        seed=payload.seed,
        mode=payload.mode,
        request=request,
        response=response,
        user=user,
        won=False,
        points=0,
        guesses_used=clicks_used,
        elapsed_seconds=body.elapsed_seconds,
    )

    return AtlasLinkGuessResponse(
        correct=False,
        click_number=clicks_used,
        clicks_remaining=0,
        is_game_over=True,
        won=False,
        points=0,
        record=AtlasLinkGuessRecord(
            click_number=clicks_used,
            country_name=dossier.name,
            iso2=dossier.iso2,
            correct=False,
            clue=None,
            heat="dry",
        ),
        categories=ordered_slots,
        flag_clue_used=flag_used,
        candidate_countries=[],
        final_candidates=final_candidates,
        reveal_steps=reveal_steps,
        target_country=dossier,
    )
