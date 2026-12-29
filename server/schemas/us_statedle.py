from datetime import date, datetime
from typing import List, Optional, Union
from pydantic import BaseModel, ConfigDict, EmailStr, Field, computed_field
from utils.language_detect import build_language_notice
from schemas.user import UserDisplay
from schemas.answer_report import ReportableQuestion
from schemas.countrydle import MapHighlight
from schemas.countrydle import CountrydleStateSchema


class USStateDisplay(BaseModel):
    id: int
    name: str
    code: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class USStatedleStateSchema(BaseModel):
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


class USStateGuessBase(BaseModel):
    guess: str
    us_state_id: Optional[int] = None
    elapsed_seconds: Optional[int] = None

class USStateGuessCreate(USStateGuessBase):
    user_id: Optional[int] = None
    guest_id: Optional[str] = None
    day_id: int
    answer: bool


class USStateGuessDisplay(BaseModel):
    id: int
    guess: str
    us_state_id: Optional[int]
    guessed_at: datetime
    answer: bool
    distance_km: Optional[int] = None
    bearing_degrees: Optional[int] = None
    bearing_direction: Optional[str] = None
    bearing_arrow: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class USStateQuestionBase(BaseModel):
    question: str = Field(max_length=100)


class USStateQuestionCreate(BaseModel):
    user_id: Optional[int]
    guest_id: Optional[str] = None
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


class USStateQuestionDisplay(ReportableQuestion):
    report_mode = "us_statedle"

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
    us_state: Optional[USStateDisplay] = None
    auto_guess: Optional[USStateGuessDisplay] = None
    map_highlight: Optional[MapHighlight] = None

    model_config = ConfigDict(from_attributes=True)

    @computed_field
    @property
    def language_notice(self) -> Optional[str]:
        return build_language_notice(self.original_question)



class USStateQuestionEnhanced(BaseModel):
    original_question: str
    valid: bool
    question: Optional[str] = None
    explanation: Optional[str] = None
    intent: Optional[str] = None
    required_info: Optional[str] = None



class USStatedleStateResponse(BaseModel):
    user: UserDisplay | None = None
    date: str
    state: USStatedleStateSchema
    guesses: List[USStateGuessDisplay]
    questions: List[USStateQuestionDisplay]
    us_state: Optional[USStateDisplay] = None


class USStatedleEndStateResponse(USStatedleStateResponse):
    us_state: USStateDisplay = Field(...)


class DayUSStateDisplay(BaseModel):
    id: int
    us_state: USStateDisplay | None
    date: date

    model_config = ConfigDict(from_attributes=True)


class USStatedleSyncSchema(BaseModel):
    state: CountrydleStateSchema
    questions: List[int]
    guesses: List[USStateGuessBase]
    date: str
