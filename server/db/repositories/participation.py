from datetime import date
from typing import Optional

from sqlalchemy import Date, String, case, cast, func, literal, or_, select, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from db.models.continental import ContinentalDay, ContinentalState
from db.models.countrydle import CountrydleDay, CountrydleState
from db.models.countydle import CountydleDay, CountydleState
from db.models.flagdle import FlagdleDay, FlagdleState
from db.models.guest_participation import GuestParticipation
from db.models.powiatdle import PowiatdleDay, PowiatdleState
from db.models.us_statedle import USStatedleDay, USStatedleState
from db.models.wojewodztwodle import WojewodztwodleDay, WojewodztwodleState
from db.models.heraldry_daily import HeraldryDailySession
from db.models.heraldry_quiz import QuizRun
from db.models.map_quiz import MapQuizDailySession
from db.models.mode_result import ModeResultRecord
from db.models.powiat_map_quiz import PowiatMapQuizSession
from map_quiz.catalog import MAP_QUIZ_SCOPES


MODE_RESULT_PARTICIPATION_MODES = (
    "flag_shades",
    "border_hop",
    "border_hop:powiaty",
    "border_hop:us_states",
    "atlas_link",
)


MODE_MODELS = (
    ("countrydle", CountrydleState, CountrydleDay, 3),
    ("us_statedle", USStatedleState, USStatedleDay, 3),
    ("powiatdle", PowiatdleState, PowiatdleDay, 3),
    ("wojewodztwodle", WojewodztwodleState, WojewodztwodleDay, 2),
    ("countydle", CountydleState, CountydleDay, 3),
    ("flagdle", FlagdleState, FlagdleDay, 6),
    ("continental", ContinentalState, ContinentalDay, 3),
)


def _participants(start_date=None, end_date=None, mode=None):
    """One completed account/browser play per puzzle; in-progress/abandoned sessions are excluded."""
    branches = []
    for key, state, day, max_guesses in MODE_MODELS:
        if mode is not None and key != mode and not (key == "continental" and mode.startswith("continental:")):
            continue
        mode_value = (
            literal("continental:") + cast(day.continent, String)
            if key == "continental" else literal(key)
        )
        day_filters = []
        if start_date is not None:
            day_filters.append(day.date >= start_date)
        if end_date is not None:
            day_filters.append(day.date <= end_date)
        if mode is not None:
            day_filters.append(mode_value == mode)

        branches.append(
            select(
                day.date.label("date"), mode_value.label("mode"), cast(day.id, String).label("day_id"),
                (literal("user:") + cast(state.user_id, String)).label("identity"),
                state.questions_asked.label("questions"), state.guesses_made.label("guesses"),
                case((state.won.is_(True), 1), else_=0).label("won"),
            )
            .join(day, day.id == state.day_id)
            .where(
                state.user_id.is_not(None),
                state.is_game_over.is_(True),
                or_(state.questions_asked > 0, state.guesses_made > 0),
                *day_filters,
            )
        )
        guest = GuestParticipation
        branches.append(
            select(
                day.date.label("date"), mode_value.label("mode"), cast(day.id, String).label("day_id"),
                (literal("guest:") + guest.guest_id).label("identity"),
                guest.questions_asked.label("questions"), guest.guesses_made.label("guesses"),
                case((guest.won.is_(True), 1), else_=0).label("won"),
            )
            .join(day, day.id == guest.day_id)
            .where(
                guest.mode == mode_value, guest.user_id.is_(None),
                or_(guest.won.is_(True), guest.guesses_made >= max_guesses),
                *day_filters,
            )
        )
    quiz_day = func.date(func.timezone("UTC", QuizRun.started_at), type_=Date)
    heraldry_modes = [
        ("heraldry", HeraldryDailySession, HeraldryDailySession.date, "coat", "county"),
        ("county_flags", HeraldryDailySession, HeraldryDailySession.date, "flag", "county"),
        ("coats_quiz", QuizRun, quiz_day, "coat", "county"),
        ("county_flags_quiz", QuizRun, quiz_day, "flag", "county"),
        ("plates_quiz", QuizRun, quiz_day, "plates", "county"),
    ]
    for scope in ("voivodeships", "london_boroughs", "england_counties"):
        for symbol in ("coat", "flag"):
            key = f"regional_symbols:{scope}:{symbol}"
            heraldry_modes.append((key, HeraldryDailySession, HeraldryDailySession.date, symbol, scope))
            heraldry_modes.append((key + ":quiz", QuizRun, quiz_day, symbol, scope))

    # Group by model so HeraldryDailySession and QuizRun are each scanned once instead of 8 times.
    for model, day_value in (
        (HeraldryDailySession, HeraldryDailySession.date),
        (QuizRun, quiz_day),
    ):
        matching = [entry for entry in heraldry_modes if entry[1] is model and (mode is None or entry[0] == mode)]
        if not matching:
            continue
        identity = case(
            (model.user_id.is_not(None), literal("user:") + cast(model.user_id, String)),
            else_=literal("guest:") + model.guest_id,
        )
        filters = []
        if len(matching) == 1:
            key, _, _, symbol_mode, entity_scope = matching[0]
            mode_expr = literal(key)
            filters.extend([model.symbol_mode == symbol_mode, model.entity_scope == entity_scope])
        else:
            mode_expr = case(
                *[
                    ((model.entity_scope == entity_scope) & (model.symbol_mode == symbol_mode), literal(key))
                    for key, _, _, symbol_mode, entity_scope in matching
                ],
                else_=literal("unknown"),
            )
            filters.append(
                or_(*[
                    (model.entity_scope == entity_scope) & (model.symbol_mode == symbol_mode)
                    for _, _, _, symbol_mode, entity_scope in matching
                ])
            )
        if start_date is not None:
            filters.append(day_value >= start_date)
        if end_date is not None:
            filters.append(day_value <= end_date)
        if model is HeraldryDailySession:
            filters.append(HeraldryDailySession.completed_at.is_not(None))
            guesses = func.json_array_length(model.guesses)
            won = case((model.won.is_(True), 1), else_=0)
        else:
            filters.append(QuizRun.status.in_(("completed", "given_up")))
            guesses = literal(0)
            won = case((model.status == "completed", 1), else_=0)
        branches.append(select(
            day_value.label("date"), mode_expr.label("mode"), model.id.label("day_id"),
            identity.label("identity"), literal(0).label("questions"), guesses.label("guesses"),
            won.label("won"),
        ).where(*filters))
    for scope in sorted(MAP_QUIZ_SCOPES):
        key = f"map_quiz:{scope}"
        if mode is not None and mode != key:
            continue
        identity = case(
            (MapQuizDailySession.user_id.is_not(None), literal("user:") + cast(MapQuizDailySession.user_id, String)),
            else_=literal("guest:") + MapQuizDailySession.guest_id,
        )
        filters = [
            MapQuizDailySession.scope == scope,
            MapQuizDailySession.completed_at.is_not(None),
        ]
        if start_date is not None:
            filters.append(MapQuizDailySession.date >= start_date)
        if end_date is not None:
            filters.append(MapQuizDailySession.date <= end_date)
        branches.append(select(
            MapQuizDailySession.date.label("date"),
            literal(key).label("mode"),
            MapQuizDailySession.id.label("day_id"),
            identity.label("identity"),
            literal(0).label("questions"),
            func.json_array_length(MapQuizDailySession.answers).label("guesses"),
            case((MapQuizDailySession.score >= 7, 1), else_=0).label("won"),
        ).where(*filters))
    if mode is None or mode == "map_quiz:powiaty":
        identity = case(
            (PowiatMapQuizSession.user_id.is_not(None), literal("user:") + cast(PowiatMapQuizSession.user_id, String)),
            else_=literal("guest:") + PowiatMapQuizSession.guest_id,
        )
        filters = [PowiatMapQuizSession.completed_at.is_not(None)]
        if start_date is not None:
            filters.append(PowiatMapQuizSession.date >= start_date)
        if end_date is not None:
            filters.append(PowiatMapQuizSession.date <= end_date)
        branches.append(select(
            PowiatMapQuizSession.date.label("date"),
            literal("map_quiz:powiaty").label("mode"),
            PowiatMapQuizSession.id.label("day_id"),
            identity.label("identity"),
            literal(0).label("questions"),
            func.json_array_length(PowiatMapQuizSession.answers).label("guesses"),
            case((PowiatMapQuizSession.score >= 6, 1), else_=0).label("won"),
        ).where(*filters))
    matching_modes = [m for m in MODE_RESULT_PARTICIPATION_MODES if mode is None or mode == m]
    if matching_modes:
        identity = case(
            (ModeResultRecord.user_id.is_not(None), literal("user:") + cast(ModeResultRecord.user_id, String)),
            else_=literal("guest:") + ModeResultRecord.guest_id,
        )
        filters = [
            ModeResultRecord.mode.in_(matching_modes),
            ModeResultRecord.completed.is_(True),
            ModeResultRecord.date.is_not(None),
            or_(ModeResultRecord.user_id.is_not(None), ModeResultRecord.guest_id.is_not(None)),
        ]
        if start_date is not None:
            filters.append(ModeResultRecord.date >= start_date)
        if end_date is not None:
            filters.append(ModeResultRecord.date <= end_date)
        branches.append(select(
            ModeResultRecord.date.label("date"),
            ModeResultRecord.mode.label("mode"),
            ModeResultRecord.id.label("day_id"),
            identity.label("identity"),
            func.coalesce(ModeResultRecord.questions_used, 0).label("questions"),
            func.coalesce(ModeResultRecord.guesses_used, 0).label("guesses"),
            case((ModeResultRecord.won.is_(True), 1), else_=0).label("won"),
        ).where(*filters))
    if not branches:
        raise ValueError(f"Unsupported participation mode: {mode}")
    rows = union_all(*branches).subquery()
    # Older state tables lack a unique user/day constraint; duplicate snapshots
    # must not multiply participants, wins or cumulative action counters.
    return select(
        rows.c.date, rows.c.mode, rows.c.day_id, rows.c.identity,
        func.max(rows.c.questions).label("questions"),
        func.max(rows.c.guesses).label("guesses"),
        func.max(rows.c.won).label("won"),
    ).group_by(rows.c.date, rows.c.mode, rows.c.day_id, rows.c.identity).subquery()


def _aggregate(participants):
    p = participants.c
    return select(
        func.count(func.distinct(p.identity)).label("total_players"),
        func.count().label("total_games"),
        func.coalesce(func.sum(p.won), 0).label("winners_count"),
        func.coalesce(func.sum(p.questions), 0).label("total_questions"),
        func.coalesce(func.sum(p.guesses), 0).label("total_guesses"),
        func.avg(case((p.won == 1, p.questions))).label("avg_questions_won"),
        func.avg(case((p.won == 1, p.guesses))).label("avg_guesses_won"),
    ).select_from(participants)


def _stats(row):
    games = int(row.total_games)
    winners = int(row.winners_count)
    return {
        "total_players": int(row.total_players),
        "total_games": games,
        "winners_count": winners,
        # Players are unique across modes; wins and rate refer to puzzle plays.
        "win_rate_pct": round(winners / games * 100, 1) if games else 0.0,
        "total_questions": int(row.total_questions),
        "total_guesses": int(row.total_guesses),
        "avg_questions_won": round(float(row.avg_questions_won or 0), 1),
        "avg_guesses_won": round(float(row.avg_guesses_won or 0), 1),
    }


class ParticipationRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_stats(self, target_date: Optional[date] = None, mode: Optional[str] = None):
        participants = _participants(target_date, target_date, mode)
        result = await self.session.execute(_aggregate(participants))
        return _stats(result.one())

    async def get_mode_stats(self, target_date: date):
        participants = _participants(target_date, target_date)
        result = await self.session.execute(
            _aggregate(participants).add_columns(participants.c.mode).group_by(participants.c.mode)
        )
        return {row.mode: _stats(row) for row in result}

    async def get_daily_stats(self, start_date: date, end_date: date):
        participants = _participants(start_date, end_date)
        result = await self.session.execute(
            _aggregate(participants).add_columns(participants.c.date).group_by(participants.c.date)
        )
        return {row.date: _stats(row) for row in result}
