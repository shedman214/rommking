"""rommking: record each streamed launch and whether it started

Revision ID: 0180_rommking_launch_events
Revises: 0179_rommking_merge_upstream
Create Date: 2026-12-29 00:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "0180_rommking_launch_events"
down_revision = "0179_rommking_merge_upstream"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rommking_launch_events",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "rom_id",
            sa.Integer(),
            sa.ForeignKey("roms.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("platform_slug", sa.String(length=100), nullable=False),
        sa.Column("ok", sa.Boolean(), nullable=False),
        sa.Column("detail", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at",
            sa.TIMESTAMP(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.TIMESTAMP(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        if_not_exists=True,
    )
    op.create_index(
        "ix_rommking_launch_events_rom_time",
        "rommking_launch_events",
        ["rom_id", "created_at"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_rommking_launch_events_ok_time",
        "rommking_launch_events",
        ["ok", "created_at"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_rommking_launch_events_user_id",
        "rommking_launch_events",
        ["user_id"],
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_table("rommking_launch_events", if_exists=True)
