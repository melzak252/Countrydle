from datetime import date, datetime
from typing import List, Optional, Union
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from schemas.user import UserDisplay
from schemas.answer_report import ReportableQuestion
from schemas.countrydle import MapHighlight
from schemas.countrydle import CountrydleStateSchema


class PowiatDisplay(BaseModel):
    id: int
    nazwa: str

    model_config = ConfigDict(from_attributes=True)


class PowiatdleStateSchema(BaseModel):
    id: int
    user_id: int
    day_id: int
    remaining_questions: int
    remaining_guesses: int
    questions_asked: int
    guesses_made: int
    is_game_over: bool
    won: bool
    points: int

    model_config = ConfigDict(from_attributes=True)


class PowiatGuessBase(BaseModel):
    guess: str
    powiat_id: Optional[int] = None
    elapsed_seconds: Optional[int] = None

class PowiatGuessCreate(PowiatGuessBase):
    user_id: Optional[int] = None
    day_id: int
    answer: bool


class PowiatGuessDisplay(BaseModel):
    id: int
    guess: str
    powiat_id: Optional[int]
    guessed_at: datetime
    answer: bool
    distance_km: Optional[int] = None
    bearing_degrees: Optional[int] = None
    bearing_direction: Optional[str] = None
    bearing_arrow: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PowiatQuestionBase(BaseModel):
    question: str = Field(max_length=100)


class PowiatQuestionCreate(BaseModel):
    user_id: Optional[int]
    day_id: int
    original_question: str
    question: Optional[str]
    valid: bool
    answer: Optional[bool] = Field(strict=True)
    clarification: Optional[str] = None
    explanation: str
    context: Optional[str]
    intent: Optional[str] = None
    required_info: Optional[str] = None
    response_ms: Optional[int] = None
    route_source: Optional[str] = None
    planner_ms: Optional[int] = None
    fallback_ms: Optional[int] = None
    map_highlight: Optional[MapHighlight] = Field(default=None, exclude=True)


class PowiatQuestionDisplay(ReportableQuestion):
    report_mode = "powiatdle"

    id: int
    original_question: str
    question: Optional[str]
    valid: bool
    answer: Optional[bool]
    clarification: Optional[str] = None
    explanation: str
    asked_at: datetime
    user_id: Optional[int] = None
    day_id: int
    context: Optional[str] = Field(default=None, exclude=True)
    user: Optional[UserDisplay] = None
    powiat: Optional[PowiatDisplay] = None
    auto_guess: Optional[PowiatGuessDisplay] = None
    map_highlight: Optional[MapHighlight] = None

    model_config = ConfigDict(from_attributes=True)



class PowiatQuestionEnhanced(BaseModel):
    original_question: str
    valid: bool
    question: Optional[str] = None
    explanation: Optional[str] = None
    intent: Optional[str] = None
    required_info: Optional[str] = None



class PowiatdleStateResponse(BaseModel):
    user: UserDisplay | None = None
    date: str
    state: PowiatdleStateSchema
    guesses: List[PowiatGuessDisplay]
    questions: List[PowiatQuestionDisplay]
    powiat: Optional[PowiatDisplay] = None


class PowiatdleEndStateResponse(PowiatdleStateResponse):
    powiat: PowiatDisplay


class DayPowiatDisplay(BaseModel):
    id: int
    powiat: PowiatDisplay | None
    date: date

    model_config = ConfigDict(from_attributes=True)


class PowiatdleSyncSchema(BaseModel):
    state: CountrydleStateSchema
    questions: List[int]
    guesses: List[PowiatGuessBase]
    date: str
