"""rommking: a per-user wishlist flag, for games the user wants a physical copy of

Revision ID: 0178_rommking_wishlist
Revises: 0177_rommking_owned_physical
Create Date: 2026-12-26 00:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "0178_rommking_wishlist"
down_revision = "0177_rommking_owned_physical"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "rom_user",
        sa.Column(
            "wishlist",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_column("rom_user", "wishlist", if_exists=True)
