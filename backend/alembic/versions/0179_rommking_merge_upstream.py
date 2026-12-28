"""rommking: join RomKing's migrations with upstream RomM's

RomKing's 0173-0178 and upstream's 0173-0178 both start from 0172. This
revision makes them one history again, so `alembic upgrade head` runs the
side a database is missing and both lines continue from here.

Revision ID: 0179_rommking_merge_upstream
Revises: 0178_genre_source, 0178_rommking_wishlist
Create Date: 2026-12-28 00:00:00.000000

"""

# revision identifiers, used by Alembic.
revision = "0179_rommking_merge_upstream"
down_revision = ("0178_genre_source", "0178_rommking_wishlist")
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
