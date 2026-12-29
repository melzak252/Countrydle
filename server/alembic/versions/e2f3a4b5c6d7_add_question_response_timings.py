"""Add per-question response timing and route source columns."""
from alembic import op
import sqlalchemy as sa

revision = "e2f3a4b5c6d7"
down_revision = "d1e2f3a4b5c6"
branch_labels = None
depends_on = None

TABLES = (
    "countrydle_questions",
    "continental_questions",
    "us_statedle_questions",
    "wojewodztwodle_questions",
    "powiatdle_questions",
    "countydle_questions",
)


def upgrade():
    for table in TABLES:
        op.add_column(table, sa.Column("response_ms", sa.Integer(), nullable=True))
        op.add_column(table, sa.Column("route_source", sa.String(32), nullable=True))
        op.add_column(table, sa.Column("planner_ms", sa.Integer(), nullable=True))
        op.add_column(table, sa.Column("fallback_ms", sa.Integer(), nullable=True))
    op.create_index(
        "ix_countrydle_questions_asked_at_route",
        "countrydle_questions",
        ["asked_at", "route_source"],
    )


def downgrade():
    op.drop_index(
        "ix_countrydle_questions_asked_at_route",
        table_name="countrydle_questions",
    )
    for table in reversed(TABLES):
        op.drop_column(table, "fallback_ms")
        op.drop_column(table, "planner_ms")
        op.drop_column(table, "route_source")
        op.drop_column(table, "response_ms")
