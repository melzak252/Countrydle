from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, EmailStr, Field, StringConstraints, ConfigDict, field_validator, model_validator


SuggestionTopic = Literal["feedback", "bug", "feature", "data"]


class SuggestionCreate(BaseModel):
    topic: SuggestionTopic = "feedback"
    message: Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)] = ""
    rating: int | None = Field(default=None, ge=1, le=5)
    name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] | None = None
    email: EmailStr | None = Field(default=None, max_length=254)

    model_config = ConfigDict(extra="forbid")

    @field_validator("name", "email", mode="before")
    @classmethod
    def normalize_optional_contact(cls, value):
        if value is None:
            return None
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @model_validator(mode="after")
    def require_message_or_rating(self):
        if not self.message and self.rating is None:
            raise ValueError("Please provide a message or a star rating.")
        return self


class SuggestionCreated(BaseModel):
    id: int


class SuggestionDisplay(BaseModel):
    id: int
    topic: SuggestionTopic
    message: str
    rating: int | None = None
    name: str | None
    email: EmailStr | None
    created_at: datetime
    reporter_username: str | None


class SuggestionList(BaseModel):
    items: list[SuggestionDisplay]
    total: int


class RatingStatusResponse(BaseModel):
    days_played: int
    eligible: bool
    has_rated: bool
    min_days: int = 3
