"""rommking: per-user age-limit exceptions (games allowed despite the limit)

Revision ID: 0175_rommking_age_exceptions
Revises: 0174_checklists
Create Date: 2026-12-23 00:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "0175_rommking_age_exceptions"
down_revision = "0174_checklists"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rommking_age_exceptions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("rom_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["rom_id"], ["roms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "rom_id", name="uq_rommking_age_exception"),
    )
    op.create_index(
        "ix_rommking_age_exceptions_user_id", "rommking_age_exceptions", ["user_id"]
    )
    op.create_index(
        "ix_rommking_age_exceptions_rom_id", "rommking_age_exceptions", ["rom_id"]
    )


def downgrade() -> None:
    # Dropping the table drops its indexes (MySQL refuses to drop an index a
    # foreign key still needs).
    op.drop_table("rommking_age_exceptions")
