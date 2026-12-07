from datetime import date, datetime
from typing import List, Optional, Union
from pydantic import BaseModel, ConfigDict, Field, computed_field
from utils.language_detect import build_language_notice
from db.models.continental import ContinentCode
from schemas.country import CountryDisplay
from schemas.countrydle import LeaderboardEntry, MapHighlight
from schemas.user import UserDisplay
from schemas.answer_report import ReportableQuestion
from schemas.fact_provenance import PublicFactEvidence


class ContinentalStateSchema(BaseModel):
    id: Optional[int] = None
    user_id: Optional[int] = None
    day_id: Optional[int] = None
    remaining_questions: int = 8
    remaining_guesses: int = 3
    questions_asked: int = 0
    guesses_made: int = 0
    is_game_over: bool = False
    won: bool = False
    points: int = 0

    model_config = ConfigDict(from_attributes=True)


class ContinentalGuessBase(BaseModel):
    guess: str
    country_id: Optional[int] = None
    elapsed_seconds: Optional[int] = None


class ContinentalGuessCreate(ContinentalGuessBase):
    user_id: Optional[int] = None
    guest_id: Optional[str] = None
    day_id: int
    answer: bool

class ContinentalGuessDisplay(BaseModel):
    id: int
    guess: str
    country_id: Optional[int] = None
    answer: bool
    guessed_at: datetime
    elapsed_seconds: Optional[int] = None
    distance_km: Optional[int] = None
    bearing_degrees: Optional[int] = None
    bearing_direction: Optional[str] = None
    bearing_arrow: Optional[str] = None
    is_game_over: Optional[bool] = None
    won: Optional[bool] = None
    points: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class ContinentalQuestionBase(BaseModel):
    question: str = Field(max_length=200)


class ContinentalQuestionDisplay(ReportableQuestion, PublicFactEvidence):
    report_mode = "continental"
    id: int
    original_question: str
    question: Optional[str] = None
    valid: bool
    answer: Optional[bool] = None
    clarification: Optional[str] = None
    explanation: Optional[str] = None
    context: Optional[str] = Field(default=None, exclude=True)
    asked_at: datetime
    auto_guess: Optional[ContinentalGuessDisplay] = None
    map_highlight: Optional[MapHighlight] = None

    model_config = ConfigDict(from_attributes=True)

    @computed_field
    @property
    def language_notice(self) -> Optional[str]:
        return build_language_notice(self.original_question)


class InvalidContinentalQuestionDisplay(ReportableQuestion, PublicFactEvidence):
    report_mode = "continental"
    id: int
    original_question: str
    valid: bool = False
    clarification: Optional[str] = None
    explanation: str
    model_config = ConfigDict(from_attributes=True)

class ContinentalStateResponse(BaseModel):
    user: Optional[UserDisplay] = None
    date: str
    state: ContinentalStateSchema
    questions: List[ContinentalQuestionDisplay]
    guesses: List[ContinentalGuessDisplay]
    country: Optional[CountryDisplay] = None


class ContinentalEndStateResponse(ContinentalStateResponse):
    country: CountryDisplay


class DayContinentalDisplay(BaseModel):
    id: int
    continent: ContinentCode
    country_id: int
    country: Optional[CountryDisplay] = None
    date: date

    model_config = ConfigDict(from_attributes=True)


class ContinentalGuessSyncItem(BaseModel):
    guess: str
    country_id: Optional[int] = None
    elapsed_seconds: Optional[int] = None


class ContinentalSyncSchema(BaseModel):
    date: str
    state: ContinentalStateSchema
    questions: List[int] = []
    guesses: List[ContinentalGuessSyncItem] = []
