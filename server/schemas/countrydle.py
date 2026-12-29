from __future__ import annotations
from datetime import datetime
from typing import List, Union, Optional
from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator
from utils.language_detect import build_language_notice

from schemas.user import ProfileDisplay, UserDisplay
from schemas.country import CountryCount, CountryDisplay, DayCountryDisplay
from version import SERVER_VERSION
from schemas.answer_report import ReportableQuestion
from schemas.fact_provenance import FactProvenanceRecord, PublicFactEvidence


class QuestionBase(BaseModel):
    question: str = Field(max_length=100)


class QuestionEnhanced(BaseModel):
    original_question: str
    question: str | None
    valid: bool
    explanation: str | None
    clarification: str | None = None
    intent: str | None = None
    required_info: str | None = None
    model_config = ConfigDict(from_attributes=True)



class MapHighlight(BaseModel):
    supported: bool = False
    matched: list[str] = Field(default_factory=list)
    eliminated: list[str] = Field(default_factory=list)
    note: str | None = None


class QuestionCreate(QuestionEnhanced):
    answer: bool | None = Field(strict=True)
    user_id: int | None
    day_id: int
    context: str | None
    guest_id: str | None = None
    server_version: str | None = SERVER_VERSION
    fact_provenance: list[dict] = Field(default_factory=list)
    response_ms: int | None = None
    route_source: str | None = None
    planner_ms: int | None = None
    fallback_ms: int | None = None
    map_highlight: MapHighlight | None = Field(default=None, exclude=True)

    model_config = ConfigDict(from_attributes=True)

    @field_validator("fact_provenance", mode="before")
    @classmethod
    def validated_evidence(cls, value):
        return [FactProvenanceRecord.model_validate(item).model_dump(mode="json") for item in value]


# Guess Schema
class GuessBase(BaseModel):
    guess: str
    country_id: int | None = None
    elapsed_seconds: int | None = None

class GuessCreate(GuessBase):
    day_id: int
    user_id: int | None = None
    answer: bool | None
    guest_id: str | None = None


class GuessDisplay(GuessBase):
    id: int
    answer: bool | None
    guessed_at: datetime
    distance_km: int | None = None
    bearing_degrees: int | None = None
    bearing_direction: str | None = None
    bearing_arrow: str | None = None

    model_config = ConfigDict(from_attributes=True)


class QuestionDisplay(ReportableQuestion, PublicFactEvidence):
    report_mode = "countrydle"
    id: int
    original_question: str
    question: str | None
    valid: bool
    answer: bool | None
    clarification: str | None = None
    user_id: int | None
    day_id: int
    asked_at: datetime
    auto_guess: GuessDisplay | None = None
    map_highlight: MapHighlight | None = None
    model_config = ConfigDict(from_attributes=True)

    @computed_field
    @property
    def language_notice(self) -> str | None:
        return build_language_notice(self.original_question)


class FullQuestionDisplay(QuestionDisplay):
    explanation: str
    clarification: str | None = None
    context: str | None = Field(default=None, exclude=True)
    user: UserDisplay | None = None
    country: CountryDisplay | None = None
    model_config = ConfigDict(from_attributes=True)


class InvalidQuestionDisplay(ReportableQuestion, PublicFactEvidence):
    report_mode = "countrydle"
    id: int
    original_question: str
    valid: bool
    answer: bool | None
    user_id: int | None
    day_id: int
    asked_at: datetime

    explanation: str

    model_config = ConfigDict(from_attributes=True)

class UserHistory(BaseModel):
    user: UserDisplay
    questions: List[Union[QuestionDisplay, InvalidQuestionDisplay]]
    guesses: List[GuessDisplay]

    model_config = ConfigDict(from_attributes=True)


class FullUserHistory(BaseModel):
    user: UserDisplay
    questions: List[FullQuestionDisplay]
    guesses: List[GuessDisplay]

    model_config = ConfigDict(from_attributes=True)


class CountrydleStateSchema(BaseModel):
    remaining_questions: int
    remaining_guesses: int
    questions_asked: int
    guesses_made: int
    is_game_over: bool
    won: bool

    model_config = ConfigDict(from_attributes=True)


class CountrydleEndStateSchema(BaseModel):
    remaining_questions: int
    remaining_guesses: int
    questions_asked: int
    guesses_made: int
    is_game_over: bool
    won: bool
    points: int

    model_config = ConfigDict(from_attributes=True)


class CountrydleStateResponse(BaseModel):
    user: UserDisplay | None = None
    date: str
    state: CountrydleStateSchema
    questions: List[FullQuestionDisplay | InvalidQuestionDisplay] = []
    guesses: List[GuessDisplay] = []
    country: CountryDisplay | None = None


class CountrydleEndStateResponse(BaseModel):
    user: UserDisplay
    country: CountryDisplay
    date: str
    state: CountrydleEndStateSchema
    questions: List[FullQuestionDisplay]
    guesses: List[GuessDisplay]


class CountrydleHistory(BaseModel):
    countries_count: List[CountryCount]
    daily_countries: List[DayCountryDisplay]

    model_config = ConfigDict(from_attributes=True)


class CountrydleSyncSchema(BaseModel):
    state: CountrydleStateSchema
    questions: List[int]  # IDs of questions asked as guest
    guesses: List[GuessBase]
    date: str


class LeaderboardEntry(BaseModel):
    id: int
    username: str
    points: int
    wins: int
    games_played: int
    average_points: float


class UserState(BaseModel):
    remaining_questions: int
    remaining_guesses: int
    questions_asked: int
    guesses_made: int
    is_game_over: bool
    won: bool
    points: int
    day: DayCountryDisplay

    model_config = ConfigDict(from_attributes=True)


class UserStatistics(BaseModel):
    user: ProfileDisplay
    points: int
    streak: int
    wins: int
    questions_asked: int
    questions_correct: int
    questions_incorrect: int
    guesses_made: int
    guesses_correct: int
    guesses_incorrect: int
    history: List[UserState]

    model_config = ConfigDict(from_attributes=True)
