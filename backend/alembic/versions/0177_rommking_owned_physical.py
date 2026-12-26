"""rommking: mark a game as also owned physically, with its region

Revision ID: 0177_rommking_owned_physical
Revises: 0176_rommking_rom_memories
Create Date: 2026-12-26 00:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "0177_rommking_owned_physical"
down_revision = "0176_rommking_rom_memories"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "rom_user",
        sa.Column(
            "owned_physical",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        if_not_exists=True,
    )
    op.add_column(
        "rom_user",
        sa.Column("owned_region", sa.String(length=50), nullable=True),
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_column("rom_user", "owned_region", if_exists=True)
    op.drop_column("rom_user", "owned_physical", if_exists=True)
