"""Add points column to powiat_map_quiz_sessions."""

import sqlalchemy as sa
from alembic import op

revision = "b9c4d1e2f3a4"
down_revision = "f8c3a2b6e7d1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("powiat_map_quiz_sessions", sa.Column("points", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("powiat_map_quiz_sessions", "points")
