"""RomKing: say what a cheat does and which buttons trigger it.

Revision ID: 0186_rommking_cheat_help
Revises: 0185_rommking_cheat_sharing
Create Date: 2027-01-01 00:00:00.000000
"""

import sqlalchemy as sa
from alembic import op

revision = "0186_rommking_cheat_help"
down_revision = "0185_rommking_cheat_sharing"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Existing codes start empty; the Cheat Vault explains them from their names.
    with op.batch_alter_table("cheat_codes", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("description", sa.Text(), nullable=True),
        )
        batch_op.add_column(
            sa.Column(
                "buttons", sa.String(length=120), nullable=False, server_default=""
            ),
        )


def downgrade() -> None:
    with op.batch_alter_table("cheat_codes", schema=None) as batch_op:
        batch_op.drop_column("buttons")
        batch_op.drop_column("description")
