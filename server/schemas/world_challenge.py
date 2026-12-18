"""Pydantic schemas for World Random Challenge."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

from schemas.country import CountryDisplay
from schemas.countrydle import MapHighlight


class WorldChallengeTargetCountry(CountryDisplay):
    iso2: Optional[str] = None


class RuleInfo(BaseModel):
    id: str
    label: str
    short_label: str
    description: str
    kind: Literal["ban", "twist"]


class ChallengePresetDisplay(BaseModel):
    id: str
    name: str
    difficulty: Literal["easy", "medium", "hard", "wild"]
    tagline: str
    max_questions: int
    max_guesses: int
    bans: list[RuleInfo] = Field(default_factory=list)
    twists: list[RuleInfo] = Field(default_factory=list)
    is_dynamic: bool = False


class WorldChallengeSessionResponse(BaseModel):
    token: str
    seed: str
    is_daily: bool
    date: str
    preset_id: str
    preset_name: str
    difficulty: Literal["easy", "medium", "hard", "wild"]
    tagline: str
    max_questions: int
    max_guesses: int
    bans: list[RuleInfo] = Field(default_factory=list)
    twists: list[RuleInfo] = Field(default_factory=list)
    auto_map_disabled: bool = False
    compass_hints_disabled: bool = False
    starting_clue: Optional[str] = None


class WorldChallengeQuestionRequest(BaseModel):
    token: str = Field(min_length=8, max_length=2048)
    question: str = Field(min_length=1, max_length=120)
    questions_asked: int = Field(default=0, ge=0, le=30)
    guesses_made: int = Field(default=0, ge=0, le=10)
    elapsed_seconds: Optional[int] = Field(default=None, ge=0, le=86400)


class RuleViolationDisplay(BaseModel):
    rule_id: str
    rule_label: str
    message: str


class WorldChallengeAutoGuess(BaseModel):
    guess: str
    country_id: int
    answer: bool
    is_game_over: bool
    won: bool
    points: int
    target_country: WorldChallengeTargetCountry


class WorldChallengeQuestionResponse(BaseModel):
    id: int
    original_question: str
    question: Optional[str] = None
    valid: bool
    answer: Optional[bool] = None
    explanation: Optional[str] = None
    clarification: Optional[str] = None
    rule_violation: Optional[RuleViolationDisplay] = None
    map_highlight: Optional[MapHighlight] = None
    fact_provenance: list[dict] = Field(default_factory=list)
    auto_guess: Optional[WorldChallengeAutoGuess] = None


class WorldChallengeGuessRequest(BaseModel):
    token: str = Field(min_length=8, max_length=2048)
    guess: Optional[str] = Field(default=None, max_length=120)
    country_id: Optional[int] = Field(default=None, ge=0)
    questions_asked: int = Field(default=0, ge=0, le=30)
    guesses_made: int = Field(default=0, ge=0, le=10)
    elapsed_seconds: Optional[int] = Field(default=None, ge=0, le=86400)


class WorldChallengeGuessResponse(BaseModel):
    guess: str
    country_id: int
    answer: bool
    distance_km: Optional[int] = None
    bearing_degrees: Optional[int] = None
    bearing_direction: Optional[str] = None
    bearing_arrow: Optional[str] = None
    is_game_over: bool
    won: bool
    points: int
    target_country: Optional[WorldChallengeTargetCountry] = None


class WorldChallengeRevealRequest(BaseModel):
    token: str = Field(min_length=8, max_length=2048)
