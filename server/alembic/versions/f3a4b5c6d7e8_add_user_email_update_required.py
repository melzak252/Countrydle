"""Add email_update_required flag to users and flag fake/temp domains."""
from alembic import op
import sqlalchemy as sa

revision = "f3a4b5c6d7e8"
down_revision = "e2f3a4b5c6d7"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "users",
        sa.Column(
            "email_update_required",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    # Keep verified=TRUE so existing flagged accounts can sign in and replace
    # their email in-app without ever emailing fake/disposable domains.
    op.execute(
        "UPDATE users SET email_update_required = TRUE "
        "WHERE lower(split_part(email, '@', 2)) IN ('gowno.com', 'advarm.com')"
    )


def downgrade():
    op.drop_column("users", "email_update_required")
