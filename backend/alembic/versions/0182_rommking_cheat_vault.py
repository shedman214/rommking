"""RomKing: private cheat code references.

Revision ID: 0182_rommking_cheat_vault
Revises: 0181_rommking_memories
Create Date: 2026-12-30 00:00:00.000000
"""

import sqlalchemy as sa
from alembic import op

revision = "0182_rommking_cheat_vault"
down_revision = "0181_rommking_memories"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "cheat_codes",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "rom_id",
            sa.Integer(),
            sa.ForeignKey("roms.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("version", sa.String(length=120), nullable=False),
        sa.Column("favorite", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False),
        if_not_exists=True,
    )
    op.create_index(
        "ix_cheat_codes_user_rom",
        "cheat_codes",
        ["user_id", "rom_id"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_cheat_codes_rom_id",
        "cheat_codes",
        ["rom_id"],
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_table("cheat_codes", if_exists=True)
