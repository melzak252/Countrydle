from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.sql import func

from db.base import Base


class UserMessage(Base):
    """Direct administrative notice or warning sent to a registered user."""

    __tablename__ = "user_messages"
    __table_args__ = (
        CheckConstraint("length(trim(title)) BETWEEN 1 AND 200", name="ck_user_messages_title"),
        CheckConstraint("length(trim(body)) BETWEEN 1 AND 4000", name="ck_user_messages_body"),
        CheckConstraint("severity IN ('info', 'warning')", name="ck_user_messages_severity"),
        Index("ix_user_messages_recipient_created", "recipient_user_id", "read_at", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    recipient_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sender_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    title = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    severity = Column(String(20), nullable=False, server_default="info", default="info")
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    read_at = Column(DateTime(timezone=True), nullable=True)
