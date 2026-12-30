"""rommking: Memories (favourite screenshots, achievement moments)

Revision ID: 0181_rommking_memories
Revises: 0180_rommking_launch_events
Create Date: 2026-12-30 00:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "0181_rommking_memories"
down_revision = "0180_rommking_launch_events"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "screenshots",
        sa.Column(
            "is_favorite",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
        if_not_exists=True,
    )
    op.add_column(
        "screenshots",
        sa.Column("memory_kind", sa.String(length=16), nullable=True),
        if_not_exists=True,
    )
    op.add_column(
        "screenshots",
        sa.Column("memory_note", sa.String(length=255), nullable=True),
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_column("screenshots", "memory_note", if_exists=True)
    op.drop_column("screenshots", "memory_kind", if_exists=True)
    op.drop_column("screenshots", "is_favorite", if_exists=True)
