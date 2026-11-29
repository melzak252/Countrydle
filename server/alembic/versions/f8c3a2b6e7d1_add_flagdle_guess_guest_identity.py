"""Store the guest browser identity on new Flagdle guesses."""

import sqlalchemy as sa
from alembic import op

revision = "f8c3a2b6e7d1"
down_revision = "d1f7a3c9e5b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("flagdle_guesses", sa.Column("guest_id", sa.String(36), nullable=True))


def downgrade() -> None:
    op.drop_column("flagdle_guesses", "guest_id")
