"""Add clarification to countydle_questions."""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d1f7a3c9e5b2"
down_revision: Union[str, Sequence[str], None] = "e9c0a1b2c3d4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "countydle_questions",
        sa.Column("clarification", sa.String(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("countydle_questions", "clarification")
