"""FastAPI endpoints for World Random Challenge (/world-challenge)."""

from __future__ import annotations

import asyncio
from datetime import date, datetime, timezone
import hashlib
import logging
import time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from country_eligibility import is_country_eligible
import countrydle.utils as gutils
from countrydle.local_answering import execute_local_plan
from countrydle.local_planner import analyze_question_for_local_plan
from db import get_db
from db.models import User
from db.repositories.country import CountryRepository
from db.repositories.countrydle import CountrydleRepository
from flagdle.utils import get_country_iso2
from game_logic import GameConfig, calculate_points, is_direct_name_win_plan
import qdrant
from schemas.countrydle import MapHighlight
from schemas.world_challenge import (
    ChallengePresetDisplay,
    RuleInfo,
    RuleViolationDisplay,
    WorldChallengeAutoGuess,
    WorldChallengeGuessRequest,
    WorldChallengeGuessResponse,
    WorldChallengeQuestionRequest,
    WorldChallengeQuestionResponse,
    WorldChallengeRevealRequest,
    WorldChallengeSessionResponse,
    WorldChallengeTargetCountry,
)
from users.utils import get_current_or_guest_user
from utils.explanation_sanitizer import sanitize_explanation_for_player
from utils.geo import enhance_guess_with_hint
from utils.guest_session import get_guest_identity
from utils.question_rate_limit import enforce_question_attempt_limit
from world_challenge.catalog import (
    BAN_RULES,
    CHALLENGE_PRESETS,
    RuleDefinition,
    TWIST_RULES,
    generate_challenge_token,
    generate_starting_clue,
    resolve_challenge_config,
    verify_challenge_token,
)
from world_challenge.rule_guard import (
    RuleViolation,
    check_plan_rule_violation,
    check_text_rule_violation,
)

logger = logging.getLogger("countrydle.world_challenge")

router = APIRouter(prefix="/world-challenge", tags=["world-challenge"])


def _rule_info(defn: RuleDefinition) -> RuleInfo:
    return RuleInfo(
        id=defn.id,
        label=defn.label,
        short_label=defn.short_label,
        description=defn.description,
        kind=defn.kind,
    )


def _target_display(country) -> WorldChallengeTargetCountry:
    return WorldChallengeTargetCountry(
        id=country.id,
        name=country.name,
        official_name=getattr(country, "official_name", None) or country.name,
        iso2=get_country_iso2(country.name),
    )


def _forbidden_names(country) -> set[str]:
    names = {country.name}
    official = getattr(country, "official_name", None)
    if official:
        names.add(official)
    return names


def _violation_response(
    *,
    original_question: str,
    improved_question: Optional[str],
    violation: RuleViolation,
) -> WorldChallengeQuestionResponse:
    return WorldChallengeQuestionResponse(
        id=int(time.time() * 1000) % 2_000_000_000,
        original_question=original_question,
        question=improved_question or original_question,
        valid=False,
        answer=None,
        explanation=violation.message,
        rule_violation=RuleViolationDisplay(
            rule_id=violation.rule_id,
            rule_label=violation.rule_label,
            message=violation.message,
        ),
    )


async def _record_daily_completion(
    session: AsyncSession,
    *,
    seed: str,
    request: Request,
    response: Response,
    user: Optional[User],
    won: bool,
    points: int,
    questions_used: int,
    guesses_used: int,
    elapsed_seconds: Optional[int],
) -> None:
    if not seed.startswith("daily-"):
        return
    try:
        challenge_date = date.fromisoformat(seed[len("daily-") :])
        from stats.service import record_mode_result

        user_id = user.id if user is not None else None
        guest_id = None if user is not None else get_guest_identity(request, response)
        await record_mode_result(
            session,
            mode="world_challenge",
            record_date=challenge_date,
            user_id=user_id,
            guest_id=guest_id,
            completed=True,
            won=won,
            points=points,
            questions_used=questions_used,
            guesses_used=guesses_used,
            elapsed_seconds=elapsed_seconds,
        )
    except Exception as exc:
        logger.warning("Could not record world_challenge daily result: %s", exc)
        try:
            await session.rollback()
        except Exception:
            pass


@router.get("/presets", response_model=list[ChallengePresetDisplay])
async def get_challenge_presets():
    """Return all curated World Random Challenge presets and their active rules."""
    return [
        ChallengePresetDisplay(
            id=preset.id,
            name=preset.name,
            difficulty=preset.difficulty,
            tagline=preset.tagline,
            max_questions=preset.max_questions,
            max_guesses=preset.max_guesses,
            bans=[_rule_info(BAN_RULES[b]) for b in preset.bans],
            twists=[_rule_info(TWIST_RULES[t]) for t in preset.twists],
            is_dynamic=preset.is_dynamic,
        )
        for preset in CHALLENGE_PRESETS
    ]


@router.get("/session", response_model=WorldChallengeSessionResponse)
async def get_challenge_session(
    seed: Optional[str] = Query(None),
    preset: Optional[str] = Query(None),
    session: AsyncSession = Depends(get_db),
):
    """Initialize a daily or custom-seed/preset World Random Challenge round."""
    all_countries = await CountryRepository(session).get_all_countries()
    eligible = [c for c in all_countries if is_country_eligible(c.name, "countrydle")]
    if not eligible:
        eligible = all_countries
    eligible.sort(key=lambda c: c.id)
    if not eligible:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No eligible countries found.",
        )

    today_str = datetime.now(timezone.utc).date().isoformat()
    clean_seed = (seed or "").strip()
    clean_preset = (preset or "").strip() or None

    if (not clean_seed or clean_seed == "daily") and clean_preset is None:
        is_daily = True
        effective_seed = f"daily-{today_str}"
    else:
        is_daily = False
        if not clean_seed or clean_seed == "daily":
            effective_seed = f"preset-{clean_preset}-{today_str}"
        else:
            effective_seed = clean_seed[:64]

    try:
        config = resolve_challenge_config(effective_seed, clean_preset)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    country_hash = int(
        hashlib.sha256(f"world-challenge-country:{effective_seed}".encode("utf-8")).hexdigest(),
        16,
    )
    target_idx = country_hash % len(eligible)
    target_country = eligible[target_idx]

    if is_daily:
        today_country = await CountrydleRepository(session).get_today_country()
        if today_country and today_country.country_id == target_country.id and len(eligible) > 1:
            target_idx = (target_idx + 1) % len(eligible)
            target_country = eligible[target_idx]

    starting_clue: Optional[str] = None
    if "starting_clue" in config.twists:
        starting_clue = await asyncio.to_thread(
            generate_starting_clue,
            target_country.name,
            config.bans,
            effective_seed,
        )

    token = generate_challenge_token(
        seed=effective_seed,
        preset_id=config.preset_id,
        country_id=target_country.id,
        bans=config.bans,
        twists=config.twists,
        max_questions=config.max_questions,
        max_guesses=config.max_guesses,
    )

    return WorldChallengeSessionResponse(
        token=token,
        seed=effective_seed,
        is_daily=is_daily,
        date=today_str,
        preset_id=config.preset_id,
        preset_name=config.preset_name,
        difficulty=config.difficulty,
        tagline=config.tagline,
        max_questions=config.max_questions,
        max_guesses=config.max_guesses,
        bans=[_rule_info(BAN_RULES[b]) for b in config.bans],
        twists=[_rule_info(TWIST_RULES[t]) for t in config.twists],
        auto_map_disabled="fog_of_war" in config.twists,
        compass_hints_disabled="no_compass_hints" in config.twists,
        starting_clue=starting_clue,
    )


@router.post("/question", response_model=WorldChallengeQuestionResponse)
async def ask_challenge_question(
    body: WorldChallengeQuestionRequest,
    request: Request,
    response: Response,
    user: Optional[User] = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    """Evaluate a yes/no question against active challenge rules and Countrydle's KB."""
    enforce_question_attempt_limit(request)

    payload = verify_challenge_token(body.token)
    if payload is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid challenge token.")

    if body.guesses_made >= payload.max_guesses or body.questions_asked >= payload.max_questions:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No more questions left or game is over!",
        )

    target_country = await CountryRepository(session).get(payload.country_id)
    if not target_country:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target country not found.")

    # Release DB transaction before planner/LLM calls.
    if hasattr(session, "commit") and callable(session.commit):
        await session.commit()

    question_id = int(time.time() * 1000) % 2_000_000_000
    planned = await asyncio.to_thread(analyze_question_for_local_plan, body.question)

    if not planned.valid:
        return WorldChallengeQuestionResponse(
            id=question_id,
            original_question=body.question,
            question=planned.improved_question or body.question,
            valid=False,
            answer=None,
            explanation=planned.explanation or "This is not a valid yes/no country question.",
        )

    local_answer = None
    if planned.supported and planned.plan:
        violation = check_plan_rule_violation(planned.plan, payload.bans)
        if violation is not None:
            return _violation_response(
                original_question=body.question,
                improved_question=planned.improved_question,
                violation=violation,
            )

        local_answer = await asyncio.to_thread(
            execute_local_plan,
            planned.plan,
            target_country.name,
            planned.improved_question or body.question,
        )

    if local_answer is not None:
        names_to_hide = _forbidden_names(target_country)
        is_direct_win = is_direct_name_win_plan(True, local_answer.answer, planned)
        auto_guess: Optional[WorldChallengeAutoGuess] = None
        if is_direct_win:
            new_guesses = min(payload.max_guesses, body.guesses_made + 1)
            points = calculate_points(
                config=GameConfig(payload.max_questions, payload.max_guesses),
                won=True,
                questions_used=body.questions_asked,
                guesses_used=new_guesses,
                elapsed_seconds=body.elapsed_seconds,
            )
            await _record_daily_completion(
                session,
                seed=payload.seed,
                request=request,
                response=response,
                user=user,
                won=True,
                points=points,
                questions_used=body.questions_asked,
                guesses_used=new_guesses,
                elapsed_seconds=body.elapsed_seconds,
            )
            auto_guess = WorldChallengeAutoGuess(
                guess=target_country.name,
                country_id=target_country.id,
                answer=True,
                is_game_over=True,
                won=True,
                points=points,
                target_country=_target_display(target_country),
            )

        raw_hl = local_answer.map_highlight
        if "fog_of_war" in payload.twists:
            map_highlight = MapHighlight(
                supported=False,
                note="Fog of War active — auto-coloring is disabled for this challenge.",
            )
        elif isinstance(raw_hl, dict):
            map_highlight = MapHighlight.model_validate(raw_hl)
        elif isinstance(raw_hl, MapHighlight):
            map_highlight = raw_hl
        else:
            map_highlight = MapHighlight(
                supported=False,
                note="Couldn't auto-color all matching countries for this question — mark the map manually.",
            )

        return WorldChallengeQuestionResponse(
            id=question_id,
            original_question=body.question,
            question=local_answer.question,
            valid=True,
            answer=local_answer.answer,
            explanation=sanitize_explanation_for_player(
                local_answer.explanation, names_to_hide, "the country"
            ),
            clarification=local_answer.clarification,
            map_highlight=map_highlight,
            fact_provenance=local_answer.fact_provenance or [],
            auto_guess=auto_guess,
        )

    # Fallback path: guard against banned topics in EN + PL BEFORE invoking Qdrant/OpenAI.
    text_violation = check_text_rule_violation(
        [body.question, planned.improved_question], payload.bans
    )
    if text_violation is not None:
        return _violation_response(
            original_question=body.question,
            improved_question=planned.improved_question,
            violation=text_violation,
        )

    from utils.fallback import retrieve_and_answer

    enhanced = gutils.question_enhanced_from_plan(body.question, planned)
    answer_dict, _context, _vector = await retrieve_and_answer(
        enhanced,
        target_country.name,
        cache_scope=("countrydle", target_country.id),
        filter_key="country_id",
        filter_value=target_country.id,
        collection_name="countries",
        context_limit=qdrant.COUNTRYDLE_CONTEXT_LIMIT,
        session=session,
        answerer=gutils.answer_question_for_entity,
        prompt_builder=gutils.answer_prompts,
        game_date=None,
    )

    if answer_dict.get("answer") is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not verify this question right now. Your turn was not deducted.",
        )

    names_to_hide = _forbidden_names(target_country)
    map_highlight = MapHighlight(
        supported=False,
        note=(
            "Fog of War active — auto-coloring is disabled for this challenge."
            if "fog_of_war" in payload.twists
            else "Couldn't auto-color all matching countries for this question — mark the map manually."
        ),
    )

    return WorldChallengeQuestionResponse(
        id=question_id,
        original_question=body.question,
        question=enhanced.question,
        valid=True,
        answer=answer_dict["answer"],
        explanation=sanitize_explanation_for_player(
            answer_dict.get("explanation"), names_to_hide, "the country"
        ),
        clarification=gutils._select_clarification(
            answer_dict.get("clarification"),
            names_to_hide,
            enhanced,
            answer_dict.get("answer"),
        ),
        map_highlight=map_highlight,
    )


@router.post("/guess", response_model=WorldChallengeGuessResponse)
async def make_challenge_guess(
    body: WorldChallengeGuessRequest,
    request: Request,
    response: Response,
    user: Optional[User] = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    """Evaluate a country guess in a World Random Challenge round."""
    payload = verify_challenge_token(body.token)
    if payload is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid challenge token.")

    if body.guesses_made >= payload.max_guesses:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No more guesses left or game is over!",
        )

    target_country = await CountryRepository(session).get(payload.country_id)
    if not target_country:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target country not found.")

    all_countries = await CountryRepository(session).get_all_countries()
    guessed_country = None
    if body.country_id is not None and body.country_id > 0:
        guessed_country = next((c for c in all_countries if c.id == body.country_id), None)
    if guessed_country is None and body.guess:
        clean = body.guess.strip().casefold()
        guessed_country = next(
            (
                c
                for c in all_countries
                if c.name.strip().casefold() == clean
                or (
                    getattr(c, "official_name", None)
                    and c.official_name.strip().casefold() == clean
                )
            ),
            None,
        )
    if guessed_country is None or not is_country_eligible(guessed_country.name, "countrydle"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Choose a country from the suggestions. To ask a question, use the Question input. No guess was used.",
        )

    is_correct = guessed_country.id == target_country.id
    new_guesses_made = body.guesses_made + 1
    is_game_over = is_correct or new_guesses_made >= payload.max_guesses

    if is_correct or "no_compass_hints" in payload.twists:
        hint = {}
    else:
        hint = enhance_guess_with_hint(
            mode="countrydle",
            guess_record={
                "guess": guessed_country.name,
                "country_id": guessed_country.id,
                "answer": False,
            },
            guess_number=new_guesses_made,
            max_guesses=payload.max_guesses,
            target_id=target_country.id,
            target_name=target_country.name,
        )

    points = calculate_points(
        config=GameConfig(payload.max_questions, payload.max_guesses),
        won=is_correct,
        questions_used=body.questions_asked,
        guesses_used=new_guesses_made,
        elapsed_seconds=body.elapsed_seconds,
    )

    if is_game_over:
        await _record_daily_completion(
            session,
            seed=payload.seed,
            request=request,
            response=response,
            user=user,
            won=is_correct,
            points=points,
            questions_used=body.questions_asked,
            guesses_used=new_guesses_made,
            elapsed_seconds=body.elapsed_seconds,
        )

    return WorldChallengeGuessResponse(
        guess=guessed_country.name,
        country_id=guessed_country.id,
        answer=is_correct,
        distance_km=hint.get("distance_km"),
        bearing_degrees=hint.get("bearing_degrees"),
        bearing_direction=hint.get("bearing_direction"),
        bearing_arrow=hint.get("bearing_arrow"),
        is_game_over=is_game_over,
        won=is_correct,
        points=points,
        target_country=_target_display(target_country) if is_game_over else None,
    )


@router.post("/reveal", response_model=WorldChallengeTargetCountry)
async def reveal_challenge_country(
    body: WorldChallengeRevealRequest,
    session: AsyncSession = Depends(get_db),
):
    """Reveal the target country for a signed challenge round."""
    payload = verify_challenge_token(body.token)
    if payload is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid challenge token.")
    target_country = await CountryRepository(session).get(payload.country_id)
    if not target_country:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target country not found.")
    return _target_display(target_country)
