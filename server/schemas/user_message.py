from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, field_validator

MessageSeverity = Literal["info", "warning"]


class AdminCreateUserMessageRequest(BaseModel):
    recipient_user_id: int
    title: str
    body: str
    severity: MessageSeverity = "info"

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not 1 <= len(cleaned) <= 200:
            raise ValueError("Title must be between 1 and 200 characters.")
        return cleaned

    @field_validator("body")
    @classmethod
    def validate_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not 1 <= len(cleaned) <= 4000:
            raise ValueError("Body must be between 1 and 4000 characters.")
        return cleaned


class AdminUserMessageItem(BaseModel):
    id: int
    recipient_user_id: int
    recipient_username: str
    sender_user_id: Optional[int] = None
    sender_username: Optional[str] = None
    title: str
    body: str
    severity: MessageSeverity
    created_at: datetime
    read_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class AdminUserMessagesResponse(BaseModel):
    total: int
    messages: List[AdminUserMessageItem]


class UserMessageItem(BaseModel):
    id: int
    title: str
    body: str
    severity: MessageSeverity
    sender_username: Optional[str] = None
    created_at: datetime
    read_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class UserMessagesResponse(BaseModel):
    unread_count: int
    messages: List[UserMessageItem]
