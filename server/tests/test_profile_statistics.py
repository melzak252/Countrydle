from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from db.repositories.profile_statistics import (
    MAP_QUIZ_WIN_THRESHOLD,
    POWIAT_MAP_QUIZ_WIN_THRESHOLD,
    ProfileStatisticsRepository,
)


def _row(
    day: date,
    score: int,
    *,
    points: int = 850,
    rounds: int = 10,
    elapsed: int | None = 45,
    completed: bool = True,
    answers: list[dict] | None = None,
    scope: str | None = None,
):
    started_at = datetime(day.year, day.month, day.day, 12, 0, 0, tzinfo=timezone.utc)
    completed_at = started_at + timedelta(seconds=elapsed or 0) if completed else None
    return SimpleNamespace(
        date=day,
        score=score,
        points=points,
        targets=list(range(1, rounds + 1)),
        answers=answers if answers is not None else [{"round": 1}],
        started_at=started_at,
        completed_at=completed_at,
        scope=scope,
    )


def test_aggregate_map_quiz_rows_computes_streaks_scores_and_perfects():
    today = date(2026, 12, 17)
    rows = [
        _row(today, 10, points=980, elapsed=38),
        _row(today - timedelta(days=1), 7, points=760, elapsed=55),
        _row(today - timedelta(days=2), 6, points=610, elapsed=62),  # loss under default threshold 7
        _row(today - timedelta(days=3), 9, points=905, elapsed=41),
        _row(today - timedelta(days=4), 8, points=840, elapsed=49),
        _row(today - timedelta(days=5), 10, points=975, elapsed=36),
    ]

    stats = ProfileStatisticsRepository._aggregate_map_quiz_rows(
        rows,
        win_threshold=MAP_QUIZ_WIN_THRESHOLD,
        today=today,
    )

    assert stats.games_played == 6
    assert stats.completed_games == 6
    assert stats.wins == 5
    assert stats.perfect_games == 2
    assert stats.best_score == 10
    assert stats.streak == 2
    assert stats.best_streak == 3
    assert stats.points == 980 + 760 + 610 + 905 + 840 + 975
    assert round(stats.average_score, 2) == round((10 + 7 + 6 + 9 + 8 + 10) / 6, 2)
    assert stats.history[0].elapsed_seconds == 38
    assert stats.history[2].won is False


def test_aggregate_map_quiz_rows_uses_powiat_threshold_six_and_ignores_untouched():
    today = date(2026, 12, 17)
    rows = [
        _row(today, 6, points=700, elapsed=50),
        _row(today - timedelta(days=1), 5, points=420, elapsed=70),
        _row(today - timedelta(days=2), 0, points=0, completed=False, answers=[]),
    ]

    stats = ProfileStatisticsRepository._aggregate_map_quiz_rows(
        rows,
        win_threshold=POWIAT_MAP_QUIZ_WIN_THRESHOLD,
        today=today,
    )

    assert stats.games_played == 2
    assert stats.completed_games == 2
    assert stats.wins == 1
    assert stats.streak == 1
    assert stats.best_streak == 1
    assert stats.history[0].won is True
    assert stats.history[1].won is False


@pytest.mark.anyio
async def test_get_map_quiz_statistics_combines_powiaty_and_scoped_sessions():
    today = datetime.now(timezone.utc).date()
    powiat_rows = [_row(today, 9, points=910)]
    scoped_rows = [
        _row(today, 10, points=995, scope="silesia_cities"),
        _row(today - timedelta(days=1), 8, points=830, scope="olsztyn_districts"),
    ]

    powiat_res = MagicMock()
    powiat_res.scalars.return_value.all.return_value = powiat_rows
    scoped_res = MagicMock()
    scoped_res.scalars.return_value.all.return_value = scoped_rows

    session = AsyncMock()
    session.execute = AsyncMock(side_effect=[powiat_res, scoped_res])

    repo = ProfileStatisticsRepository(session)
    user = SimpleNamespace(id=1)

    map_stats = await repo._get_map_quiz_statistics(user)

    assert list(map_stats.keys()) == ["silesia_cities", "powiaty", "olsztyn_districts"]
    assert map_stats["silesia_cities"].perfect_games == 1
    assert map_stats["powiaty"].points == 910
    assert map_stats["olsztyn_districts"].average_score == 8.0
