"""RomKing: version history for hacks and mods that get updated.

Revision ID: 0187_rommking_game_updates
Revises: 0186_rommking_cheat_help
Create Date: 2027-01-01 00:00:00.000000
"""

import sqlalchemy as sa
from alembic import op

revision = "0187_rommking_game_updates"
down_revision = "0186_rommking_cheat_help"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "game_updates",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "rom_id",
            sa.Integer(),
            sa.ForeignKey("roms.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("version", sa.String(40), nullable=False),
        sa.Column("title", sa.String(120), nullable=False, server_default=""),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column("released_on", sa.Date(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_game_updates_rom_released", "game_updates", ["rom_id", "released_on"]
    )


def downgrade() -> None:
    op.drop_table("game_updates")
