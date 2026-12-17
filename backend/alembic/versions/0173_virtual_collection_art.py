"""Virtual collection art: a stored poster and description per virtual collection

Virtual collections are a view, so their posters and descriptions live in a
table of their own, keyed by the (type, name) pair the view reports. No row
means the collection keeps its generated description and cover collage.

Revision ID: 0173_virtual_collection_art
Revises: 0172_roms_search_table
Create Date: 2026-12-17 00:00:00.000000

"""

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = "0173_virtual_collection_art"
down_revision = "0172_roms_search_table"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "virtual_collection_art",
        sa.Column("type", sa.String(length=50), nullable=False),
        sa.Column("name", sa.String(length=400), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("path_cover_s", sa.Text(), nullable=True),
        sa.Column("path_cover_l", sa.Text(), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("type", "name"),
    )


def downgrade() -> None:
    op.drop_table("virtual_collection_art")
