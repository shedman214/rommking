"""RomKing: let users share a cheat code with other users.

Revision ID: 0184_rommking_cheat_sharing
Revises: 0183_rommking_cheat_catalog
Create Date: 2027-01-01 00:00:00.000000
"""

import sqlalchemy as sa
from alembic import op

revision = "0184_rommking_cheat_sharing"
down_revision = "0183_rommking_cheat_catalog"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Existing codes stay private.
    op.add_column(
        "cheat_codes",
        sa.Column(
            "is_public",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_column("cheat_codes", "is_public", if_exists=True)
