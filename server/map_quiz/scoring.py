"""Shared distance calculation and proximity scoring for all Map Quiz modes."""

from __future__ import annotations

import math

from map_quiz.catalog import MAP_QUIZ_CATALOG

DAILY_ROUND_COUNT = 10

# (scale_km, max_km): misses closer than max_km earn up to 85 pts via exponential decay.
MAP_QUIZ_DISTANCE_PARAMS: dict[str, tuple[float, float]] = {
    "powiaty": (100.0, 400.0),
    **{cfg.scope: (cfg.scale_km, cfg.max_km) for cfg in MAP_QUIZ_CATALOG},
}

_EARTH_RADIUS_KM = 6371.0088


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Return great-circle distance in kilometers rounded to 1 decimal place."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(_EARTH_RADIUS_KM * c, 1)


def score_map_quiz_round(scope: str, correct: bool, distance_km: float | None) -> int:
    """Return 100 pts on exact hit, or 0..85 proximity points based on distance."""
    if correct:
        return 100
    if distance_km is None or distance_km < 0:
        return 0
    scale_km, max_km = MAP_QUIZ_DISTANCE_PARAMS.get(scope, (100.0, 400.0))
    if distance_km >= max_km:
        return 0
    return min(85, max(0, int(round(85 * math.exp(-distance_km / scale_km)))))


def sum_answer_points(answers: list[dict] | None) -> int:
    """Sum per-round points with fallback to 100/0 for legacy answer payloads."""
    total = 0
    for ans in answers or []:
        pts = ans.get("points")
        if pts is not None:
            total += int(pts)
        elif ans.get("correct"):
            total += 100
    return total


def calculate_map_quiz_points(
    score: int,
    elapsed_seconds: int,
    streak: int = 0,
    *,
    proximity_points: int | None = None,
    win_threshold: int = 7,
) -> int:
    """Calculate total daily Map Quiz points combining base/proximity, speed, and streak."""
    clamped_score = max(0, min(int(score), DAILY_ROUND_COUNT))
    max_base = DAILY_ROUND_COUNT * 100
    if proximity_points is None:
        if clamped_score <= 0:
            return 0
        base_points = clamped_score * 100
    else:
        base_points = max(0, min(max_base, int(proximity_points)))
        if base_points <= 0:
            return 0

    speed_factor = max(0.0, 1.0 - min(max(elapsed_seconds, 0), 180) / 180.0)
    speed_bonus = int(round(200 * (base_points / max_base) * speed_factor))
    streak_bonus = min(max(streak, 0) * 25, 250) if clamped_score >= win_threshold else 0
    return base_points + speed_bonus + streak_bonus
