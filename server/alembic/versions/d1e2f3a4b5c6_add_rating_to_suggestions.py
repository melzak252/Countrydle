"""Add optional rating and guest_id columns to suggestions."""
from alembic import op
import sqlalchemy as sa

revision = "d1e2f3a4b5c6"
down_revision = "c0d1e2f3a4b5"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("suggestions", sa.Column("rating", sa.Integer(), nullable=True))
    op.add_column("suggestions", sa.Column("guest_id", sa.String(36), nullable=True))
    op.create_check_constraint(
        "ck_suggestions_rating",
        "suggestions",
        "rating IS NULL OR (rating BETWEEN 1 AND 5)",
    )
    op.create_index("ix_suggestions_guest_id", "suggestions", ["guest_id"])


def downgrade():
    op.drop_index("ix_suggestions_guest_id", table_name="suggestions")
    op.drop_constraint("ck_suggestions_rating", "suggestions", type_="check")
    op.drop_column("suggestions", "guest_id")
    op.drop_column("suggestions", "rating")
