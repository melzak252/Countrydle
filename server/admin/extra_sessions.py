"""Admin views for Map Quizzes and stateless daily modes (Flag Shades, Border Hop, Atlas Link)."""
from __future__ import annotations

from collections import Counter
from datetime import date, datetime
import hashlib
from typing import Any

from sqlalchemy import Integer, String, case, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from db.models.country import Country
from db.models.flagdle import FlagdleDay
from db.models.map_quiz import MapQuizDailySession
from db.models.mode_result import ModeResultRecord
from db.models.powiat import Powiat
from db.models.powiat_map_quiz import PowiatMapQuizSession
from db.models.user import User
from map_quiz.catalog import MAP_QUIZ_CATALOG
from schemas.admin import (
    AdminGameSessionItem,
    AdminGameSessionTimelineEvent,
    AdminTargetStrategyStats,
    AdminTopGuessStat,
)

MAP_QUIZ_ADMIN_MODES: dict[str, dict[str, Any]] = {
    "map_quiz:powiaty": {
        "label": "Powiat Map Quiz",
        "target": "10 Polish counties",
        "model": PowiatMapQuizSession,
        "scope": None,
        "win_threshold": 6,
    },
    **{
        f"map_quiz:{cfg.scope}": {
            "label": cfg.title,
            "target": cfg.target_label,
            "model": MapQuizDailySession,
            "scope": cfg.scope,
            "win_threshold": cfg.win_threshold,
        }
        for cfg in MAP_QUIZ_CATALOG
    },
}

MODE_RESULT_ADMIN_MODES: dict[str, dict[str, str]] = {
    "flag_shades": {
        "label": "Flag Shades",
        "default_target": "Daily grayscale flag",
    },
    "border_hop": {
        "label": "Border Hop: World",
        "default_target": "Daily country route",
        "border_mode": "countries",
    },
    "border_hop:powiaty": {
        "label": "Border Hop: Powiaty",
        "default_target": "Daily powiat route",
        "border_mode": "powiaty",
    },
    "border_hop:us_states": {
        "label": "Border Hop: US States",
        "default_target": "Daily US state route",
        "border_mode": "us_states",
    },
    "atlas_link": {
        "label": "Atlas Link",
        "default_target": "Daily hidden country",
    },
}


def extra_session_mode(mode: str) -> str | None:
    if mode in MAP_QUIZ_ADMIN_MODES:
        return "map_quiz"
    if mode in MODE_RESULT_ADMIN_MODES:
        return "mode_result"
    return None


async def resolve_flag_shades_target(session: AsyncSession, day: date) -> str:
    fallback = MODE_RESULT_ADMIN_MODES["flag_shades"]["default_target"]
    try:
        from flagdle.flag_logic import is_country_eligible

        all_countries = (await session.scalars(select(Country).order_by(Country.id))).all()
        eligible = [c for c in all_countries if is_country_eligible(c.name, "flagdle")]
        if not eligible:
            eligible = list(all_countries)
        if not eligible:
            return fallback
        eligible.sort(key=lambda c: c.id)

        seed_hash = int(
            hashlib.sha256(f"flag-shades:daily-{day.isoformat()}".encode("utf-8")).hexdigest(),
            16,
        )
        target_idx = seed_hash % len(eligible)
        target_country = eligible[target_idx]

        day_flag_country_id = (
            await session.execute(select(FlagdleDay.country_id).where(FlagdleDay.date == day))
        ).scalar_one_or_none()
        if day_flag_country_id and day_flag_country_id == target_country.id and len(eligible) > 1:
            target_country = eligible[(target_idx + 1) % len(eligible)]
        return target_country.name
    except Exception:
        return fallback


def resolve_border_hop_target(border_mode: str, day: date, fallback: str) -> str:
    try:
        from explore.border_hop import _get_daily_border_hop_pair

        pair = _get_daily_border_hop_pair(border_mode, day)
        if pair:
            return f"{pair[0]} \u2192 {pair[1]}"
    except Exception:
        pass
    return fallback


def resolve_atlas_link_target(day: date) -> str:
    fallback = MODE_RESULT_ADMIN_MODES["atlas_link"]["default_target"]
    try:
        from atlas_link.engine import get_atlas_link_index, select_target_country_id

        index = get_atlas_link_index()
        target_id = select_target_country_id(index, f"daily-{day.isoformat()}", mode="daily")
        return index.countries[target_id].name
    except Exception:
        return fallback


async def _resolve_mode_result_target(session: AsyncSession, mode: str, day: date) -> str:
    cfg = MODE_RESULT_ADMIN_MODES[mode]
    if mode == "flag_shades":
        return await resolve_flag_shades_target(session, day)
    if mode == "atlas_link":
        return resolve_atlas_link_target(day)
    return resolve_border_hop_target(cfg["border_mode"], day, cfg["default_target"])


async def extra_overview_targets(session: AsyncSession, day: date) -> list[tuple[str, str, str]]:
    items: list[tuple[str, str, str]] = [
        (mode_key, cfg["label"], cfg["target"])
        for mode_key, cfg in MAP_QUIZ_ADMIN_MODES.items()
    ]
    for mode_key, cfg in MODE_RESULT_ADMIN_MODES.items():
        target = await _resolve_mode_result_target(session, mode_key, day)
        items.append((mode_key, cfg["label"], target))
    return items


def _map_quiz_filters(mode: str, day: date):
    cfg = MAP_QUIZ_ADMIN_MODES[mode]
    model = cfg["model"]
    filters = [model.date == day, model.completed_at.is_not(None)]
    if cfg["scope"] is not None:
        filters.append(model.scope == cfg["scope"])
    return cfg, model, filters


def _duration_seconds(started_at: datetime | None, completed_at: datetime | None) -> int | None:
    if not started_at or not completed_at:
        return None
    delta = completed_at.replace(tzinfo=None) - started_at.replace(tzinfo=None)
    return max(0, int(delta.total_seconds()))


def _powiat_target_name(row: PowiatMapQuizSession, round_idx: int) -> str:
    targets = row.targets or []
    if 0 <= round_idx < len(targets):
        return targets[round_idx].get("name") or f"Round {round_idx + 1}"
    return f"Round {round_idx + 1}"


def _build_map_quiz_timeline(
    row: PowiatMapQuizSession | MapQuizDailySession,
    is_powiat: bool,
    powiat_names: dict[int, str],
) -> list[AdminGameSessionTimelineEvent]:
    events: list[AdminGameSessionTimelineEvent] = []
    for idx, entry in enumerate(row.answers or []):
        correct = bool(entry.get("correct"))
        timestamp = None
        if not is_powiat and isinstance(entry.get("at"), str):
            try:
                timestamp = datetime.fromisoformat(entry["at"])
            except ValueError:
                timestamp = None

        if is_powiat:
            round_idx = entry.get("round", idx)
            target_name = _powiat_target_name(row, round_idx)
            guess_id = entry.get("guess_id")
            clicked_name = powiat_names.get(guess_id, f"Powiat #{guess_id}") if guess_id is not None else "?"
            label_prefix = f"R{round_idx + 1}"
        else:
            round_num = entry.get("round", idx + 1)
            target_name = entry.get("target_name") or f"Round {round_num}"
            clicked_name = entry.get("clicked_name") or "?"
            label_prefix = f"R{round_num}"

        guess_text = f"{label_prefix}: {target_name}" if correct else f"{label_prefix}: {target_name} \u2192 {clicked_name}"
        events.append(
            AdminGameSessionTimelineEvent(
                event_type="guess",
                id=idx + 1,
                timestamp=timestamp,
                guess=guess_text,
                correct=correct,
            )
        )
    return events


async def _query_map_quiz_sessions(
    session: AsyncSession,
    mode: str,
    day: date,
    status_filter: str | None,
    player_type_filter: str | None,
    page: int,
    limit: int,
) -> tuple[list[AdminGameSessionItem], int]:
    cfg, model, filters = _map_quiz_filters(mode, day)
    threshold = cfg["win_threshold"]

    if status_filter:
        normalized = status_filter.lower().strip()
        if normalized == "won":
            filters.append(model.score >= threshold)
        elif normalized == "lost":
            filters.append(model.score < threshold)
        else:
            return [], 0

    if player_type_filter == "guest":
        filters.append(model.user_id.is_(None))
    elif player_type_filter == "registered":
        filters.append(model.user_id.is_not(None))

    total = (await session.execute(select(func.count()).select_from(model).where(*filters))).scalar_one()
    statement = (
        select(model, User.username)
        .outerjoin(User, model.user_id == User.id)
        .where(*filters)
        .order_by(model.completed_at.desc(), model.id)
        .offset((page - 1) * limit)
        .limit(limit)
    )
    rows = (await session.execute(statement)).all()

    is_powiat = cfg["scope"] is None
    powiat_names: dict[int, str] = {}
    if is_powiat and rows:
        guess_ids = {
            entry.get("guess_id")
            for row, _ in rows
            for entry in (row.answers or [])
            if entry.get("guess_id") is not None
        }
        if guess_ids:
            powiat_rows = (
                await session.execute(select(Powiat.id, Powiat.nazwa).where(Powiat.id.in_(guess_ids)))
            ).all()
            powiat_names = {pid: pname for pid, pname in powiat_rows}

    items: list[AdminGameSessionItem] = []
    for row, username in rows:
        is_guest = row.user_id is None
        round_total = len(row.targets or []) or 10
        points = (row.points if row.points is not None else (row.score or 0) * 100) if is_powiat else row.points
        items.append(
            AdminGameSessionItem(
                session_id=row.id,
                mode=mode,
                day_id=None,
                game_date=day.isoformat(),
                target_name=cfg["target"],
                target_subtitle=f"Score {row.score}/{round_total}",
                user_id=row.user_id,
                username=(f"Guest {row.guest_id[:8]}" if is_guest else username or f"User #{row.user_id}"),
                is_guest=is_guest,
                status="won" if row.score >= threshold else "lost",
                questions_asked=0,
                guesses_made=len(row.answers or []),
                duration_seconds=_duration_seconds(row.started_at, row.completed_at),
                started_at=row.started_at,
                completed_at=row.completed_at,
                points=points,
                solved_count=row.score,
                timeline=_build_map_quiz_timeline(row, is_powiat, powiat_names),
            )
        )
    return items, total


async def _query_mode_result_sessions(
    session: AsyncSession,
    mode: str,
    day: date,
    status_filter: str | None,
    player_type_filter: str | None,
    page: int,
    limit: int,
) -> tuple[list[AdminGameSessionItem], int]:
    filters = [
        ModeResultRecord.mode == mode,
        ModeResultRecord.date == day,
        ModeResultRecord.completed.is_(True),
        or_(ModeResultRecord.user_id.is_not(None), ModeResultRecord.guest_id.is_not(None)),
    ]
    if status_filter:
        normalized = status_filter.lower().strip()
        if normalized == "won":
            filters.append(ModeResultRecord.won.is_(True))
        elif normalized == "lost":
            filters.append(ModeResultRecord.won.is_(False))
        else:
            return [], 0

    if player_type_filter == "guest":
        filters.append(ModeResultRecord.user_id.is_(None))
    elif player_type_filter == "registered":
        filters.append(ModeResultRecord.user_id.is_not(None))

    total = (
        await session.execute(select(func.count()).select_from(ModeResultRecord).where(*filters))
    ).scalar_one()
    statement = (
        select(ModeResultRecord, User.username)
        .outerjoin(User, ModeResultRecord.user_id == User.id)
        .where(*filters)
        .order_by(ModeResultRecord.completed_at.desc(), ModeResultRecord.id)
        .offset((page - 1) * limit)
        .limit(limit)
    )
    rows = (await session.execute(statement)).all()
    target_name = await _resolve_mode_result_target(session, mode, day)

    items: list[AdminGameSessionItem] = []
    for row, username in rows:
        is_guest = row.user_id is None
        subtitle = (
            f"Optimal: {row.max_score} hops"
            if mode.startswith("border_hop") and row.max_score is not None
            else None
        )
        duration = int(round(row.elapsed_seconds)) if row.elapsed_seconds is not None else None
        items.append(
            AdminGameSessionItem(
                session_id=row.id,
                mode=mode,
                day_id=None,
                game_date=day.isoformat(),
                target_name=target_name,
                target_subtitle=subtitle,
                user_id=row.user_id,
                username=(
                    f"Guest {row.guest_id[:8]}"
                    if is_guest and row.guest_id
                    else (username or f"User #{row.user_id}")
                ),
                is_guest=is_guest,
                status="won" if row.won else "lost",
                questions_asked=int(row.questions_used or 0),
                guesses_made=int(row.guesses_used or 0),
                duration_seconds=duration,
                started_at=row.completed_at,
                completed_at=row.completed_at,
                points=row.points,
                solved_count=row.score,
                timeline=[],
            )
        )
    return items, total


async def query_extra_sessions(
    session: AsyncSession,
    mode: str,
    day: date,
    status_filter: str | None,
    player_type_filter: str | None,
    page: int,
    limit: int,
) -> tuple[list[AdminGameSessionItem], int]:
    kind = extra_session_mode(mode)
    if kind == "map_quiz":
        return await _query_map_quiz_sessions(session, mode, day, status_filter, player_type_filter, page, limit)
    if kind == "mode_result":
        return await _query_mode_result_sessions(session, mode, day, status_filter, player_type_filter, page, limit)
    return [], 0


async def query_extra_stats(session: AsyncSession, mode: str, day: date) -> AdminTargetStrategyStats:
    kind = extra_session_mode(mode)
    if kind == "map_quiz":
        cfg, model, filters = _map_quiz_filters(mode, day)
        identity = case(
            (model.user_id.is_not(None), "user:" + cast(model.user_id, String)),
            else_="guest:" + model.guest_id,
        )
        won_expr = model.score >= cfg["win_threshold"]
        total, players, wins = (
            await session.execute(
                select(
                    func.count(),
                    func.count(func.distinct(identity)),
                    func.coalesce(func.sum(cast(won_expr, Integer)), 0),
                )
                .select_from(model)
                .where(*filters)
            )
        ).one()

        rows = (await session.execute(select(model).where(*filters))).scalars().all()
        target_counts: Counter[str] = Counter()
        target_correct: Counter[str] = Counter()
        is_powiat = cfg["scope"] is None
        for row in rows:
            for idx, entry in enumerate(row.answers or []):
                if is_powiat:
                    tname = _powiat_target_name(row, entry.get("round", idx))
                else:
                    tname = entry.get("target_name") or f"Round {entry.get('round', idx + 1)}"
                target_counts[tname] += 1
                if entry.get("correct"):
                    target_correct[tname] += 1
        top_guesses = [
            AdminTopGuessStat(
                guess=name,
                count=count,
                correct_pct=round(target_correct[name] / count * 100, 1),
            )
            for name, count in target_counts.most_common(10)
        ]
        return AdminTargetStrategyStats(
            target_name=cfg["target"],
            game_date=day.isoformat(),
            total_players=players,
            win_rate_pct=round(wins / total * 100, 1) if total else 0.0,
            top_guesses=top_guesses,
        )

    filters = [
        ModeResultRecord.mode == mode,
        ModeResultRecord.date == day,
        ModeResultRecord.completed.is_(True),
        or_(ModeResultRecord.user_id.is_not(None), ModeResultRecord.guest_id.is_not(None)),
    ]
    identity = case(
        (ModeResultRecord.user_id.is_not(None), "user:" + cast(ModeResultRecord.user_id, String)),
        else_="guest:" + ModeResultRecord.guest_id,
    )
    total, players, wins = (
        await session.execute(
            select(
                func.count(),
                func.count(func.distinct(identity)),
                func.coalesce(func.sum(cast(ModeResultRecord.won, Integer)), 0),
            )
            .select_from(ModeResultRecord)
            .where(*filters)
        )
    ).one()
    target_name = await _resolve_mode_result_target(session, mode, day)
    return AdminTargetStrategyStats(
        target_name=target_name,
        game_date=day.isoformat(),
        total_players=players,
        win_rate_pct=round(wins / total * 100, 1) if total else 0.0,
        top_guesses=[],
    )
