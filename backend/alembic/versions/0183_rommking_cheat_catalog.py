"""RomKing: reviewed, hash-bound cheat references.

Revision ID: 0183_rommking_cheat_catalog
Revises: 0182_rommking_cheat_vault
"""

import sqlalchemy as sa
from alembic import op

from utils.database import is_postgresql

revision = "0183_rommking_cheat_catalog"
down_revision = "0182_rommking_cheat_vault"
branch_labels = None
depends_on = None

# MariaDB and MySQL index these foreign keys implicitly; PostgreSQL does not.
POSTGRESQL_FK_INDEXES = (
    ("ix_cheat_catalog_entries_platform_id", "platform_id"),
    ("ix_cheat_catalog_entries_submitted_by", "submitted_by"),
)


def upgrade() -> None:
    op.create_table(
        "cheat_catalog_entries",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "rom_id",
            sa.Integer(),
            sa.ForeignKey("roms.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "platform_id",
            sa.Integer(),
            sa.ForeignKey("platforms.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "submitted_by",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("file_sha1", sa.String(40), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("category", sa.String(80), nullable=False),
        sa.Column("format", sa.String(32), nullable=False),
        sa.Column("source", sa.String(255), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False),
        if_not_exists=True,
    )
    op.create_index(
        "ix_cheat_catalog_rom_id",
        "cheat_catalog_entries",
        ["rom_id"],
        if_not_exists=True,
    )
    if is_postgresql(op.get_bind()):
        for name, column in POSTGRESQL_FK_INDEXES:
            op.create_index(
                name, "cheat_catalog_entries", [column], if_not_exists=True
            )


def downgrade() -> None:
    op.drop_table("cheat_catalog_entries", if_exists=True)
