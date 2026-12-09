import hashlib
import hmac
import math
import sqlite3
from datetime import date, datetime, timezone
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_db
from db.models.powiat import Powiat
from db.models.powiat_map_quiz import PowiatMapQuizSession
from db.models.user import User
from game_logic import count_consecutive_daily_wins
from map_quiz.scoring import (
    calculate_map_quiz_points,
    haversine_km,
    score_map_quiz_round,
    sum_answer_points,
)
from map_quiz.service import add_account_points
from schemas.powiat_map_quiz import (
    DailyMapQuizAnswerRequest,
    DailyMapQuizState,
    MapQuizDailyStats,
    MapQuizHistoryResponse,
)
from users.utils import get_current_or_guest_user, get_current_user
from utils.guest_session import SECRET_KEY, get_guest_identity, read_guest_identity


ROUND_COUNT = 10
WIN_SCORE_THRESHOLD = 6
MIN_PUBLIC_STATS_COMPLETIONS = 5
DAILY_SET_VERSION = "v1"

router = APIRouter(prefix="/map-quiz", tags=["powiat-map-quiz"])



def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_today() -> date:
    return utc_now().date()


def _powiat_facts_db_path() -> Path | None:
    here = Path(__file__).resolve()
    candidates = [
        here.parents[1] / "data" / "powiat_facts.sqlite",
        here.parents[2] / "data" / "powiat_facts.sqlite",
    ]
    for db_path in candidates:
        if db_path.is_file():
            return db_path
    return None


@lru_cache(maxsize=1)
def _load_powiat_coords() -> dict[str, tuple[float, float]]:
    db_path = _powiat_facts_db_path()
    if db_path is None:
        return {}
    try:
        conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        try:
            rows = conn.execute(
                "SELECT name, latitude, longitude FROM powiats "
                "WHERE latitude IS NOT NULL AND longitude IS NOT NULL"
            ).fetchall()
        finally:
            conn.close()
        if rows:
            return {
                str(name).strip().lower(): (float(lat), float(lon))
                for name, lat, lon in rows
            }
    except sqlite3.Error:
        return {}
    return {}


def _powiat_distance_km(target_name: str, clicked_name: str, correct: bool) -> float | None:
    if correct:
        return 0.0
    coords = _load_powiat_coords()
    target_coords = coords.get(target_name.strip().lower())
    clicked_coords = coords.get(clicked_name.strip().lower())
    if target_coords is None or clicked_coords is None:
        return None
    return haversine_km(
        target_coords[0], target_coords[1], clicked_coords[0], clicked_coords[1]
    )


def _scoring_elapsed(started_at: datetime, finished_at: datetime) -> int:
    return max(1, math.ceil((finished_at - started_at).total_seconds()))


async def _powiat_streak_for(session: AsyncSession, row: PowiatMapQuizSession) -> int:
    owner = (
        PowiatMapQuizSession.user_id == row.user_id
        if row.user_id is not None
        else and_(
            PowiatMapQuizSession.user_id.is_(None),
            PowiatMapQuizSession.guest_id == row.guest_id,
        )
    )
    previous = (
        await session.execute(
            select(PowiatMapQuizSession.date, PowiatMapQuizSession.score >= WIN_SCORE_THRESHOLD)
            .where(
                owner,
                PowiatMapQuizSession.date < row.date,
                PowiatMapQuizSession.completed_at.is_not(None),
            )
            .order_by(PowiatMapQuizSession.date.desc())
        )
    ).all()
    return count_consecutive_daily_wins(previous, row.date) + 1


def _lock_key(owner: str, day: date) -> int:
    raw = f"powiat-map-quiz:{day.isoformat()}:{owner}".encode()
    return int.from_bytes(hashlib.sha256(raw).digest()[:8], "big", signed=True)


async def _lock_owner(session: AsyncSession, owner: str, day: date) -> None:
    await session.execute(select(func.pg_advisory_xact_lock(_lock_key(owner, day))))


async def _daily_targets(session: AsyncSession, day: date) -> list[dict[str, int | str]]:
    await _lock_owner(session, "shared-sequence", day)
    stored_targets = await session.scalar(
        select(PowiatMapQuizSession.targets)
        .where(PowiatMapQuizSession.date == day)
        .order_by(PowiatMapQuizSession.started_at.asc())
        .limit(1)
    )
    if stored_targets is not None:
        if len(stored_targets) != ROUND_COUNT:
            raise HTTPException(status_code=503, detail="Powiat quiz data is unavailable.")
        return stored_targets

    rows = (await session.execute(select(Powiat.id, Powiat.nazwa))).all()
    if len(rows) < ROUND_COUNT:
        raise HTTPException(status_code=503, detail="Powiat quiz data is unavailable.")

    ordered = sorted(
        rows,
        key=lambda row: hmac.new(
            SECRET_KEY.encode(),
            f"powiat-map-quiz-{DAILY_SET_VERSION}:{day.isoformat()}:{row.id}".encode(),
            hashlib.sha256,
        ).digest(),
    )
    return [{"id": row.id, "name": row.nazwa} for row in ordered[:ROUND_COUNT]]


def _row_for_owner_query(day: date, user: User | None, guest_id: str | None):
    statement = select(PowiatMapQuizSession).where(PowiatMapQuizSession.date == day)
    if user is not None:
        return statement.where(PowiatMapQuizSession.user_id == user.id)
    if guest_id is not None:
        return statement.where(
            PowiatMapQuizSession.user_id.is_(None),
            PowiatMapQuizSession.guest_id == guest_id,
        )
    return None


async def _owned_today(
    session: AsyncSession,
    day: date,
    user: User | None,
    guest_id: str | None,
    *,
    for_update: bool = False,
) -> PowiatMapQuizSession | None:
    if user is not None:
        statement = _row_for_owner_query(day, user, None)
        if for_update:
            statement = statement.with_for_update().execution_options(populate_existing=True)
        row = await session.scalar(statement)
        if row is not None:
            return row

    if guest_id is None:
        return None
    statement = _row_for_owner_query(day, None, guest_id)
    if for_update:
        statement = statement.with_for_update().execution_options(populate_existing=True)
    return await session.scalar(statement)


async def _get_or_create_today(
    session: AsyncSession,
    request: Request,
    response: Response,
    user: User | None,
    day: date,
) -> PowiatMapQuizSession:
    guest_id = read_guest_identity(request)
    if user is None:
        guest_id = get_guest_identity(request, response)

    if user is not None:
        await _lock_owner(session, f"user:{user.id}", day)
        row = await _owned_today(session, day, user, None, for_update=True)
        if row is not None:
            await session.commit()
            return row

    if guest_id is not None:
        if user is not None:
            await _lock_owner(session, f"guest:{guest_id}", day)
        row = await _owned_today(session, day, None, guest_id, for_update=True)
        if row is not None:
            await session.commit()
            return row

    targets = await _daily_targets(session, day)
    row = PowiatMapQuizSession(
        id=str(uuid4()),
        date=day,
        user_id=user.id if user is not None else None,
        guest_id=None if user is not None else guest_id,
        targets=targets,
        answers=[],
        score=0,
        started_at=utc_now(),
    )
    session.add(row)
    await session.commit()
    return row


def _progress_answers(row: PowiatMapQuizSession) -> list[dict]:
    return [
        {
            "round": answer["round"],
            "target_name": row.targets[answer["round"]]["name"],
            "guess_id": answer["guess_id"],
            "clicked_name": answer.get("clicked_name"),
            "correct": answer["correct"],
            "distance_km": answer.get("distance_km"),
            "points": answer.get("points", 100 if answer.get("correct") else 0),
        }
        for answer in row.answers
    ]


def _answer_result(answer: dict | None) -> dict | None:
    if answer is None:
        return None
    return {
        "round": answer["round"],
        "guess_id": answer["guess_id"],
        "clicked_name": answer.get("clicked_name"),
        "correct": answer["correct"],
        "distance_km": answer.get("distance_km"),
        "points": answer.get("points", 100 if answer.get("correct") else 0),
    }


def _daily_state(row: PowiatMapQuizSession, last_answer: dict | None = None) -> dict:
    expected_round = len(row.answers)
    current_target = (
        row.targets[expected_round]["name"] if expected_round < ROUND_COUNT else None
    )
    elapsed_seconds = (
        _scoring_elapsed(row.started_at, row.completed_at)
        if row.completed_at is not None
        else None
    )
    return {
        "date": row.date,
        "round_count": ROUND_COUNT,
        "expected_round": expected_round,
        "current_target": current_target,
        "score": row.score,
        "points": row.points if row.points is not None else sum_answer_points(row.answers),
        "elapsed_seconds": elapsed_seconds,
        "is_complete": row.completed_at is not None,
        "answers": _progress_answers(row),
        "last_answer": _answer_result(last_answer),
    }


@router.get("/daily", response_model=DailyMapQuizState)
async def get_daily(
    request: Request,
    response: Response,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    row = await _get_or_create_today(session, request, response, user, utc_today())
    return _daily_state(row)


@router.post("/daily/answer", response_model=DailyMapQuizState)
async def submit_answer(
    body: DailyMapQuizAnswerRequest,
    request: Request,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    day = utc_today()
    guest_id = read_guest_identity(request)
    row = await _owned_today(session, day, user, guest_id, for_update=True)
    if row is None:
        raise HTTPException(status_code=404, detail="Start today's quiz before answering.")

    current_round = len(row.answers)
    if body.expected_round < current_round:
        previous = row.answers[body.expected_round]
        if previous["guess_id"] == body.guess_id:
            return _daily_state(row, previous)
        raise HTTPException(status_code=409, detail="That round was already answered differently.")
    if body.expected_round > current_round or current_round >= ROUND_COUNT:
        raise HTTPException(status_code=409, detail="The expected round does not match the current quiz.")

    guessed_powiat = await session.get(Powiat, body.guess_id)
    if guessed_powiat is None:
        raise HTTPException(status_code=422, detail="guess_id must identify a Powiat.")

    target_entry = row.targets[current_round]
    correct = body.guess_id == target_entry["id"]
    distance_km = _powiat_distance_km(target_entry["name"], guessed_powiat.nazwa, correct)
    round_points = score_map_quiz_round("powiaty", correct, distance_km)
    answer = {
        "round": current_round,
        "guess_id": body.guess_id,
        "clicked_name": guessed_powiat.nazwa,
        "correct": correct,
        "distance_km": distance_km,
        "points": round_points,
    }
    row.answers = [*row.answers, answer]
    row.score += int(correct)
    completed_now = len(row.answers) == ROUND_COUNT
    if completed_now:
        row.completed_at = utc_now()
        elapsed = _scoring_elapsed(row.started_at, row.completed_at)
        streak = await _powiat_streak_for(session, row) if row.score >= WIN_SCORE_THRESHOLD else 0
        row.points = calculate_map_quiz_points(
            row.score,
            elapsed,
            streak,
            proximity_points=sum_answer_points(row.answers),
            win_threshold=WIN_SCORE_THRESHOLD,
        )
        await add_account_points(session, row.user_id, row.points)

    await session.commit()
    state_payload = _daily_state(row, answer)
    return state_payload


@router.get("/history", response_model=MapQuizHistoryResponse)
async def get_history(
    request: Request,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    guest_id = read_guest_identity(request)
    if user is None and guest_id is None:
        return {"items": [], "total": 0}

    if user is not None:
        owner_filter = PowiatMapQuizSession.user_id == user.id
        if guest_id is not None:
            owner_filter = or_(
                owner_filter,
                and_(
                    PowiatMapQuizSession.user_id.is_(None),
                    PowiatMapQuizSession.guest_id == guest_id,
                ),
            )
    else:
        owner_filter = and_(
            PowiatMapQuizSession.user_id.is_(None),
            PowiatMapQuizSession.guest_id == guest_id,
        )

    rows = (
        await session.scalars(
            select(PowiatMapQuizSession)
            .where(
                owner_filter,
                PowiatMapQuizSession.date <= utc_today(),
                PowiatMapQuizSession.completed_at.is_not(None),
            )
            .order_by(PowiatMapQuizSession.date.desc())
        )
    ).all()
    items = [
        {
            "date": row.date,
            "score": row.score,
            "points": row.points if row.points is not None else (row.score * 100),
            "round_count": ROUND_COUNT,
            "completed_at": row.completed_at,
            "answers": _progress_answers(row),
        }
        for row in rows
    ]
    return {"items": items, "total": len(items)}


@router.get("/daily/stats", response_model=MapQuizDailyStats)
async def get_daily_stats(session: AsyncSession = Depends(get_db)):
    day = utc_today()
    score_rows = (
        await session.execute(
            select(PowiatMapQuizSession.score, func.count())
            .where(
                PowiatMapQuizSession.date == day,
                PowiatMapQuizSession.completed_at.is_not(None),
            )
            .group_by(PowiatMapQuizSession.score)
        )
    ).all()
    completed_count = sum(count for _, count in score_rows)
    if completed_count < MIN_PUBLIC_STATS_COMPLETIONS:
        return {
            "date": day,
            "completed_count": None,
            "average_score": None,
            "score_distribution": None,
        }

    score_distribution = {str(score): 0 for score in range(ROUND_COUNT + 1)}
    total_score = 0
    for score, count in score_rows:
        score_distribution[str(score)] = count
        total_score += score * count
    return {
        "date": day,
        "completed_count": completed_count,
        "average_score": round(total_score / completed_count, 2),
        "score_distribution": score_distribution,
    }


async def _claim_guest_session(
    session: AsyncSession, user: User, guest_id: str | None, day: date
) -> PowiatMapQuizSession:
    await _lock_owner(session, f"user:{user.id}", day)
    account_row = await session.scalar(
        select(PowiatMapQuizSession)
        .where(
            PowiatMapQuizSession.date == day,
            PowiatMapQuizSession.user_id == user.id,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if account_row is not None and account_row.answers:
        await session.commit()
        return account_row

    if guest_id is None:
        if account_row is not None:
            await session.commit()
            return account_row
        raise HTTPException(status_code=404, detail="No guest quiz session is available to claim.")

    await _lock_owner(session, f"guest:{guest_id}", day)
    guest_row = await session.scalar(
        select(PowiatMapQuizSession)
        .where(
            PowiatMapQuizSession.date == day,
            PowiatMapQuizSession.user_id.is_(None),
            PowiatMapQuizSession.guest_id == guest_id,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if guest_row is None:
        if account_row is not None:
            await session.commit()
            return account_row
        raise HTTPException(status_code=404, detail="No guest quiz session is available to claim.")

    if account_row is not None:
        await session.delete(account_row)
        await session.flush()
    guest_row.user_id = user.id
    guest_row.guest_id = None
    if guest_row.completed_at is not None:
        elapsed = _scoring_elapsed(guest_row.started_at, guest_row.completed_at)
        streak = (
            await _powiat_streak_for(session, guest_row)
            if guest_row.score >= WIN_SCORE_THRESHOLD
            else 0
        )
        guest_row.points = calculate_map_quiz_points(
            guest_row.score,
            elapsed,
            streak,
            proximity_points=sum_answer_points(guest_row.answers),
            win_threshold=WIN_SCORE_THRESHOLD,
        )
        await add_account_points(session, guest_row.user_id, guest_row.points)
    await session.commit()
    return guest_row


@router.post("/daily/claim", response_model=DailyMapQuizState)
async def claim_daily(
    request: Request,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
):
    if user is None:
        raise HTTPException(status_code=401, detail="Authentication is required to claim a guest session.")
    row = await _claim_guest_session(session, user, read_guest_identity(request), utc_today())
    return _daily_state(row)
