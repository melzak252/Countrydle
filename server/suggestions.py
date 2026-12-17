from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_db
from db.models import (
    ContinentalDay,
    ContinentalState,
    CountrydleDay,
    CountrydleState,
    CountydleDay,
    CountydleState,
    FlagdleDay,
    FlagdleState,
    GuestParticipation,
    HeraldryDailySession,
    MapQuizDailySession,
    ModeResultRecord,
    PowiatMapQuizSession,
    PowiatdleDay,
    PowiatdleState,
    Suggestion,
    USStatedleDay,
    USStatedleState,
    User,
    WojewodztwodleDay,
    WojewodztwodleState,
)
from schemas.suggestion import (
    RatingStatusResponse,
    SuggestionCreate,
    SuggestionCreated,
    SuggestionDisplay,
    SuggestionList,
)
from users.utils import get_admin_user, get_current_or_guest_user
from utils.guest_session import get_guest_identity, read_guest_identity
from utils.question_rate_limit import QuestionAttemptLimiter, client_network_key


router = APIRouter(tags=["suggestions"])
admin_router = APIRouter(prefix="/admin/suggestions", tags=["admin"])
submission_limiter = QuestionAttemptLimiter(max_requests=5)
MIN_DAYS_FOR_RATING = 3


async def enforce_submission_limit(request: Request) -> None:
    retry_after = submission_limiter.retry_after(client_network_key(request))
    if retry_after is not None:
        raise HTTPException(
            status_code=429,
            detail="Too many suggestions. Please wait before submitting again.",
            headers={"Retry-After": str(retry_after)},
        )


async def _collect_dates(session: AsyncSession, stmt, played_dates: set[date]) -> None:
    try:
        rows = (await session.execute(stmt)).scalars().all()
        for day_val in rows:
            if day_val is not None:
                played_dates.add(day_val)
    except OperationalError:
        return


async def _count_played_days(
    session: AsyncSession,
    user_id: int | None,
    guest_id: str | None,
) -> int:
    if user_id is None and not guest_id:
        return 0

    played_dates: set[date] = set()
    qa_and_flag_modes = (
        ("countrydle", CountrydleState, CountrydleDay),
        ("us_statedle", USStatedleState, USStatedleDay),
        ("powiatdle", PowiatdleState, PowiatdleDay),
        ("wojewodztwodle", WojewodztwodleState, WojewodztwodleDay),
        ("countydle", CountydleState, CountydleDay),
        ("flagdle", FlagdleState, FlagdleDay),
    )

    if user_id is not None:
        for _mode_key, state_model, day_model in qa_and_flag_modes:
            await _collect_dates(
                session,
                select(day_model.date)
                .distinct()
                .join(state_model, state_model.day_id == day_model.id)
                .where(state_model.user_id == user_id, state_model.is_game_over.is_(True)),
                played_dates,
            )
        await _collect_dates(
            session,
            select(ContinentalDay.date)
            .distinct()
            .join(ContinentalState, ContinentalState.day_id == ContinentalDay.id)
            .where(ContinentalState.user_id == user_id, ContinentalState.is_game_over.is_(True)),
            played_dates,
        )
        for session_model in (HeraldryDailySession, MapQuizDailySession, PowiatMapQuizSession):
            await _collect_dates(
                session,
                select(session_model.date)
                .distinct()
                .where(session_model.user_id == user_id, session_model.completed_at.is_not(None)),
                played_dates,
            )
        await _collect_dates(
            session,
            select(ModeResultRecord.date)
            .distinct()
            .where(
                ModeResultRecord.user_id == user_id,
                ModeResultRecord.completed.is_(True),
                ModeResultRecord.date.is_not(None),
            ),
            played_dates,
        )
    else:
        for mode_key, _state_model, day_model in qa_and_flag_modes:
            await _collect_dates(
                session,
                select(day_model.date)
                .distinct()
                .join(GuestParticipation, GuestParticipation.day_id == day_model.id)
                .where(
                    GuestParticipation.guest_id == guest_id,
                    GuestParticipation.mode == mode_key,
                ),
                played_dates,
            )
        await _collect_dates(
            session,
            select(ContinentalDay.date)
            .distinct()
            .join(GuestParticipation, GuestParticipation.day_id == ContinentalDay.id)
            .where(
                GuestParticipation.guest_id == guest_id,
                GuestParticipation.mode.in_(
                    (
                        "continental:europe",
                        "continental:asia",
                        "continental:africa",
                        "continental:americas",
                    )
                ),
            ),
            played_dates,
        )
        for session_model in (HeraldryDailySession, MapQuizDailySession, PowiatMapQuizSession):
            await _collect_dates(
                session,
                select(session_model.date)
                .distinct()
                .where(
                    session_model.user_id.is_(None),
                    session_model.guest_id == guest_id,
                    session_model.completed_at.is_not(None),
                ),
                played_dates,
            )
        await _collect_dates(
            session,
            select(ModeResultRecord.date)
            .distinct()
            .where(
                ModeResultRecord.user_id.is_(None),
                ModeResultRecord.guest_id == guest_id,
                ModeResultRecord.completed.is_(True),
                ModeResultRecord.date.is_not(None),
            ),
            played_dates,
        )

    return len(played_dates)


@router.get("/suggestions/rating-status", response_model=RatingStatusResponse)
async def get_rating_status(
    request: Request,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    guest_id = None if user is not None else read_guest_identity(request)
    days_played = await _count_played_days(session, user.id if user is not None else None, guest_id)

    has_rated = False
    if user is not None:
        existing = (
            await session.execute(
                select(Suggestion.id)
                .where(Suggestion.reporter_id == user.id, Suggestion.rating.is_not(None))
                .limit(1)
            )
        ).scalar_one_or_none()
        has_rated = existing is not None
    elif guest_id is not None:
        existing = (
            await session.execute(
                select(Suggestion.id)
                .where(Suggestion.guest_id == guest_id, Suggestion.rating.is_not(None))
                .limit(1)
            )
        ).scalar_one_or_none()
        has_rated = existing is not None

    return RatingStatusResponse(
        days_played=days_played,
        eligible=(days_played >= MIN_DAYS_FOR_RATING and not has_rated),
        has_rated=has_rated,
        min_days=MIN_DAYS_FOR_RATING,
    )


@router.post(
    "/suggestions", response_model=SuggestionCreated, status_code=201,
    dependencies=[Depends(enforce_submission_limit)],
)
async def submit_suggestion(
    payload: SuggestionCreate,
    request: Request,
    response: Response,
    user: User | None = Depends(get_current_or_guest_user),
    session: AsyncSession = Depends(get_db),
):
    guest_id = None
    if user is None:
        guest_id = (
            get_guest_identity(request, response)
            if payload.rating is not None
            else read_guest_identity(request)
        )

    suggestion = Suggestion(
        topic=payload.topic,
        message=payload.message,
        rating=payload.rating,
        name=payload.name,
        email=payload.email,
        reporter_id=user.id if user is not None else None,
        guest_id=guest_id,
    )
    session.add(suggestion)
    await session.commit()
    await session.refresh(suggestion)
    return SuggestionCreated(id=suggestion.id)


@admin_router.get("", response_model=SuggestionList)
async def list_suggestions(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=25, ge=1, le=100),
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    count = await session.execute(select(func.count(Suggestion.id)))
    result = await session.execute(
        select(Suggestion, User.username)
        .outerjoin(User, User.id == Suggestion.reporter_id)
        .order_by(Suggestion.created_at.desc(), Suggestion.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    items = [
        SuggestionDisplay(
            id=suggestion.id,
            topic=suggestion.topic,
            message=suggestion.message,
            rating=suggestion.rating,
            name=suggestion.name,
            email=suggestion.email,
            created_at=suggestion.created_at,
            reporter_username=username,
        )
        for suggestion, username in result.all()
    ]
    return SuggestionList(items=items, total=count.scalar_one())
