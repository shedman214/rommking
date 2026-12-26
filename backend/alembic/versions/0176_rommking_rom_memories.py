"""rommking: remember a deleted game's user data so re-adding it restores it

Revision ID: 0176_rommking_rom_memories
Revises: 0175_rommking_age_exceptions
Create Date: 2026-12-25 00:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

from utils.database import CustomJSON

# revision identifiers, used by Alembic.
revision = "0176_rommking_rom_memories"
down_revision = "0175_rommking_age_exceptions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rommking_rom_memories",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("platform_id", sa.Integer(), nullable=False),
        sa.Column("deleted_rom_id", sa.Integer(), nullable=False),
        sa.Column("fs_name", sa.String(length=450), nullable=False),
        sa.Column("name", sa.String(length=400), nullable=True),
        sa.Column("sha1_hashes", CustomJSON(), nullable=False),
        sa.Column("file_keys", CustomJSON(), nullable=False),
        sa.Column("rows", CustomJSON(), nullable=False),
        sa.Column("detached", CustomJSON(), nullable=False),
        sa.Column("deleted_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["platform_id"], ["platforms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_rommking_rom_memories_platform_id",
        "rommking_rom_memories",
        ["platform_id"],
    )


def downgrade() -> None:
    op.drop_table("rommking_rom_memories")
