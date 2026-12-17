"""Add user_messages table for direct admin-to-user messages."""
from alembic import op
import sqlalchemy as sa

revision = "c0d1e2f3a4b5"
down_revision = "b9c4d1e2f3a4"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "user_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "recipient_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "sender_user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("severity", sa.String(20), nullable=False, server_default="info"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("length(trim(title)) BETWEEN 1 AND 200", name="ck_user_messages_title"),
        sa.CheckConstraint("length(trim(body)) BETWEEN 1 AND 4000", name="ck_user_messages_body"),
        sa.CheckConstraint("severity IN ('info', 'warning')", name="ck_user_messages_severity"),
    )
    op.create_index("ix_user_messages_recipient_user_id", "user_messages", ["recipient_user_id"])
    op.create_index(
        "ix_user_messages_recipient_created",
        "user_messages",
        ["recipient_user_id", "read_at", "created_at"],
    )


def downgrade():
    op.drop_index("ix_user_messages_recipient_created", table_name="user_messages")
    op.drop_index("ix_user_messages_recipient_user_id", table_name="user_messages")
    op.drop_table("user_messages")
