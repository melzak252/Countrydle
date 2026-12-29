"""Shared per-question response timing, route classification, and latency reporting."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import math
import statistics
import time
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.models.continental import ContinentalQuestion
from db.models.countydle import CountydleQuestion
from db.models.powiatdle import PowiatdleQuestion
from db.models.question import CountrydleQuestion
from db.models.us_statedle import USStatedleQuestion
from db.models.wojewodztwodle import WojewodztwodleQuestion

QUESTION_MODE_MODELS = {
    "countrydle": CountrydleQuestion,
    "continental": ContinentalQuestion,
    "us_statedle": USStatedleQuestion,
    "wojewodztwodle": WojewodztwodleQuestion,
    "powiatdle": PowiatdleQuestion,
    "countydle": CountydleQuestion,
}

# Two-sided 95% Student-t critical values for df = 1..30 (use 1.96 for df > 30).
_T_CRIT_95 = {
    1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571,
    6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
    11: 2.201, 12: 2.179, 13: 2.160, 14: 2.145, 15: 2.131,
    16: 2.120, 17: 2.110, 18: 2.101, 19: 2.093, 20: 2.086,
    21: 2.080, 22: 2.074, 23: 2.069, 24: 2.064, 25: 2.060,
    26: 2.056, 27: 2.052, 28: 2.048, 29: 2.045, 30: 2.042,
}
_Z_95 = 1.959963984540054


def classify_route_source(evidence: dict | None, question_create: Any = None) -> str:
    """Return the normalized execution path label for a question."""
    ev = evidence or {}
    planner = ev.get("planner") or {}
    fallback = ev.get("fallback") or {}
    if fallback or ev.get("retrieval_duration_ms") is not None:
        return "fallback_cache" if fallback.get("cache_hit") is True else "fallback"
    if planner.get("provider") == "template" or ev.get("template_answered"):
        return "template"
    if planner.get("cache_hit") is True:
        return "plan_cache"
    if planner.get("provider") == "gemini" or planner.get("attempts"):
        return "planner"
    if getattr(question_create, "valid", None) is False:
        return "template" if planner.get("deterministic_invalid") else "invalid"
    return "planner"


def attach_question_timing(
    question_create: Any,
    evidence: dict | None,
    started_perf: float,
) -> None:
    """Attach server-side elapsed ms and route/stage timing fields to a QuestionCreate."""
    if question_create is None:
        return
    ev = evidence or {}
    planner = ev.get("planner") or {}
    fb_dict = ev.get("fallback") or {}

    response_ms = max(0, int(round((time.perf_counter() - started_perf) * 1000)))
    planner_raw = planner.get("duration_ms")
    planner_ms = (
        max(0, int(round(planner_raw)))
        if isinstance(planner_raw, (int, float))
        else None
    )
    retrieval_raw = ev.get("retrieval_duration_ms")
    fb_llm_raw = fb_dict.get("duration_ms")
    if isinstance(retrieval_raw, (int, float)) or isinstance(fb_llm_raw, (int, float)):
        fallback_ms = max(0, int(round((retrieval_raw or 0.0) + (fb_llm_raw or 0.0))))
    else:
        fallback_ms = None

    route_source = classify_route_source(ev, question_create)
    for field_name, value in (
        ("response_ms", response_ms),
        ("route_source", route_source),
        ("planner_ms", planner_ms),
        ("fallback_ms", fallback_ms),
    ):
        if hasattr(question_create, field_name):
            setattr(question_create, field_name, value)


def _percentile(sorted_values: list[float], pct: float) -> float:
    k = (len(sorted_values) - 1) * (pct / 100.0)
    lo = math.floor(k)
    hi = math.ceil(k)
    if lo == hi:
        return float(sorted_values[int(k)])
    return float(sorted_values[lo] + (k - lo) * (sorted_values[hi] - sorted_values[lo]))


def summarize_latencies(values: list[int | float]) -> dict[str, Any]:
    """Compute sample count, mean, SD, 95% mean CI, p50, p90, p95, min, and max."""
    n = len(values)
    if n == 0:
        return {
            "n": 0,
            "mean_ms": None,
            "sd_ms": None,
            "mean_ci95_ms": None,
            "p50_ms": None,
            "p90_ms": None,
            "p95_ms": None,
            "min_ms": None,
            "max_ms": None,
        }
    s = sorted(float(v) for v in values)
    mean = statistics.fmean(s)
    if n >= 2:
        sd = statistics.stdev(s)
        se = sd / math.sqrt(n)
        crit = _T_CRIT_95.get(n - 1, _Z_95)
        ci95 = [round(max(0.0, mean - crit * se), 1), round(mean + crit * se, 1)]
        sd_out = round(sd, 1)
    else:
        sd_out = None
        ci95 = None
    return {
        "n": n,
        "mean_ms": round(mean, 1),
        "sd_ms": sd_out,
        "mean_ci95_ms": ci95,
        "p50_ms": round(_percentile(s, 50), 1),
        "p90_ms": round(_percentile(s, 90), 1),
        "p95_ms": round(_percentile(s, 95), 1),
        "min_ms": round(s[0], 1),
        "max_ms": round(s[-1], 1),
    }


def wilson_ci95_pct(count: int, total: int) -> list[float] | None:
    """Compute the 95% Wilson score interval for a binomial proportion (in percent)."""
    if total <= 0:
        return None
    p = count / total
    z2 = _Z_95 * _Z_95
    denom = 1.0 + z2 / total
    center = (p + z2 / (2.0 * total)) / denom
    half = _Z_95 * math.sqrt((p * (1.0 - p) + z2 / (4.0 * total)) / total) / denom
    return [round(max(0.0, (center - half) * 100.0), 2), round(min(100.0, (center + half) * 100.0), 2)]


def _bucket_payload(rows: list[tuple[int, str | None, int | None, int | None, bool]], total: int) -> dict[str, Any]:
    stats = summarize_latencies([r[0] for r in rows])
    planner_vals = [r[2] for r in rows if r[2] is not None]
    fallback_vals = [r[3] for r in rows if r[3] is not None]
    n = len(rows)
    stats.update({
        "share_pct": round((n / total) * 100.0, 2) if total > 0 else None,
        "share_ci95_pct": wilson_ci95_pct(n, total),
        "planner_stage_mean_ms": round(statistics.fmean(planner_vals), 1) if planner_vals else None,
        "fallback_stage_mean_ms": round(statistics.fmean(fallback_vals), 1) if fallback_vals else None,
    })
    return stats


async def build_question_latency_report(
    session: AsyncSession,
    *,
    days: int = 30,
    mode: str = "countrydle",
) -> dict[str, Any]:
    """Aggregate stored response timings across one or all text-question modes."""
    if mode == "all":
        selected_models = list(QUESTION_MODE_MODELS.items())
    elif mode in QUESTION_MODE_MODELS:
        selected_models = [(mode, QUESTION_MODE_MODELS[mode])]
    else:
        raise ValueError(f"Unsupported mode: {mode!r}")

    # `asked_at` columns are timezone-naive UTC timestamps in PostgreSQL.
    cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)
    all_rows: list[tuple[int, str | None, int | None, int | None, bool]] = []
    for _mode_key, model in selected_models:
        result = await session.execute(
            select(
                model.response_ms,
                model.route_source,
                model.planner_ms,
                model.fallback_ms,
                model.valid,
            ).where(
                model.asked_at >= cutoff,
                model.response_ms.is_not(None),
            )
        )
        all_rows.extend(result.all())

    total = len(all_rows)
    buckets: dict[str, Any] = {
        "all": _bucket_payload(all_rows, total),
        "template": _bucket_payload([r for r in all_rows if r[1] == "template"], total),
        "plan_cache": _bucket_payload([r for r in all_rows if r[1] == "plan_cache"], total),
        "planner": _bucket_payload([r for r in all_rows if r[1] == "planner"], total),
        "fallback": _bucket_payload(
            [r for r in all_rows if r[1] in ("fallback", "fallback_cache")], total
        ),
    }
    invalid_rows = [r for r in all_rows if r[1] == "invalid"]
    if invalid_rows:
        buckets["invalid"] = _bucket_payload(invalid_rows, total)

    return {
        "mode": mode,
        "days": days,
        "cutoff_utc": cutoff.isoformat(),
        "total_timed_questions": total,
        "buckets": buckets,
    }
