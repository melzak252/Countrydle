from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.sql import func

from db.base import Base


class Suggestion(Base):
    __tablename__ = "suggestions"
    __table_args__ = (
        CheckConstraint("rating IS NULL OR (rating BETWEEN 1 AND 5)", name="ck_suggestions_rating"),
        Index("ix_suggestions_created_at_id", "created_at", "id"),
    )

    id = Column(Integer, primary_key=True)
    topic = Column(String(16), nullable=False)
    message = Column(Text, nullable=False)
    rating = Column(Integer, nullable=True)
    name = Column(String(100), nullable=True)
    email = Column(String(254), nullable=True)
    reporter_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    guest_id = Column(String(36), nullable=True, index=True)
    created_at = Column(DateTime, nullable=False, server_default=func.now())
