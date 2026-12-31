"""Pydantic schemas for Atlas Link (/atlas-link) detective map mode."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

AtlasLinkTier = Literal["border", "core", "simple", "flag", "none"]
AtlasLinkCategory = Literal[
    "region",
    "language",
    "religion",
    "water",
    "history",
    "currency",
    "flag",
    "geo",
]
AtlasLinkRarity = Literal["rare", "uncommon", "common", "border", "fallback"]
AtlasLinkHeat = Literal["win", "border", "rare", "medium", "broad", "dry"]
AtlasLinkMode = Literal["daily", "endless"]
AtlasLinkDifficulty = Literal["easy", "normal", "hard"]


class AtlasLinkClue(BaseModel):
    tier: AtlasLinkTier
    tier_rank: Literal[1, 2, 3, 4]
    category: AtlasLinkCategory
    label: str
    detail: str
    shared_count: Optional[int] = None
    rarity: AtlasLinkRarity
    is_dry_fallback: bool = False
    short_label: str = ""
    matching_countries: list[str] = Field(default_factory=list)


class AtlasLinkCategorySlot(BaseModel):
    id: AtlasLinkCategory
    title: str
    clues: list[str] = Field(default_factory=list)
    rarity: Optional[AtlasLinkRarity] = None
    locked: bool = False


class AtlasLinkTargetCountry(BaseModel):
    id: int
    name: str
    official_name: str
    iso2: str
    summary_facts: dict[str, list[str]] = Field(default_factory=dict)


class AtlasLinkCountryOption(BaseModel):
    name: str
    iso2: str


class AtlasLinkSessionResponse(BaseModel):
    token: str
    seed: str
    mode: AtlasLinkMode
    difficulty: AtlasLinkDifficulty = "normal"
    date: str
    max_clicks: int
    categories: list[AtlasLinkCategorySlot]
    countries: list[AtlasLinkCountryOption]


class AtlasLinkGuessRequest(BaseModel):
    token: str
    guess: str = Field(..., min_length=1, max_length=120)
    previous_guesses: list[str] = Field(default_factory=list)
    elapsed_seconds: Optional[int] = Field(default=None, ge=0, le=86400)


class AtlasLinkGuessRecord(BaseModel):
    click_number: int
    country_name: str
    iso2: str
    correct: bool
    clue: Optional[AtlasLinkClue] = None
    heat: AtlasLinkHeat
    candidates_before: Optional[int] = None
    candidates_after: Optional[int] = None


class AtlasLinkRevealStep(BaseModel):
    click_number: int
    candidates_before: int
    candidates_after: int


class AtlasLinkGuessResponse(BaseModel):
    correct: bool
    click_number: int
    clicks_remaining: int
    is_game_over: bool
    won: bool
    points: int
    record: AtlasLinkGuessRecord
    categories: list[AtlasLinkCategorySlot]
    flag_clue_used: bool
    candidate_countries: list[str] = Field(default_factory=list)
    final_candidates: list[str] = Field(default_factory=list)
    reveal_steps: list[AtlasLinkRevealStep] = Field(default_factory=list)
    target_country: Optional[AtlasLinkTargetCountry] = None


class AtlasLinkGiveUpRequest(BaseModel):
    token: str
    previous_guesses: list[str] = Field(default_factory=list)
    elapsed_seconds: Optional[int] = Field(default=None, ge=0, le=86400)
