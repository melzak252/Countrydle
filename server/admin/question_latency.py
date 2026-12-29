"""Admin-only question response latency report endpoint."""
import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from db import get_db
from db.models.user import User
from users.utils import get_admin_user
from utils.question_timing import QUESTION_MODE_MODELS, build_question_latency_report

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/question-latency", tags=["admin"])
ALLOWED_MODES = frozenset(QUESTION_MODE_MODELS) | {"all"}


@router.get("")
async def get_question_latency(
    days: int = Query(default=30, ge=1, le=366),
    mode: str = Query(default="countrydle"),
    admin: User = Depends(get_admin_user),
    session: AsyncSession = Depends(get_db),
):
    if mode not in ALLOWED_MODES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported mode {mode!r}. Allowed values: {', '.join(sorted(ALLOWED_MODES))}.",
        )
    try:
        return await build_question_latency_report(session, days=days, mode=mode)
    except Exception as exc:
        logger.exception("Admin question latency report failed")
        raise HTTPException(
            status_code=503,
            detail="Could not load question latency report. Please try again.",
        ) from exc
