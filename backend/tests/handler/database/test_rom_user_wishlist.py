from tests.factories import make_rom

from handler.database import db_rom_handler
from models.platform import Platform
from models.user import User


def test_wishlist_is_set_on_many_games_and_rows_are_created(
    admin_user: User, platform: Platform
):
    has_row = make_rom(platform, "Has a row")
    no_row = make_rom(platform, "No row yet")
    db_rom_handler.add_rom_user(rom_id=has_row.id, user_id=admin_user.id)

    changed = db_rom_handler.set_rom_user_wishlist(
        admin_user.id, [has_row.id, no_row.id], True
    )

    assert changed == 2
    for rom in (has_row, no_row):
        row = db_rom_handler.get_rom_user(rom.id, admin_user.id)
        assert row is not None and row.wishlist is True


def test_taking_games_off_touches_only_wished_rows(
    admin_user: User, platform: Platform
):
    wished = make_rom(platform, "Wished")
    never = make_rom(platform, "Never seen")
    db_rom_handler.set_rom_user_wishlist(admin_user.id, [wished.id], True)

    changed = db_rom_handler.set_rom_user_wishlist(
        admin_user.id, [wished.id, never.id], False
    )

    assert changed == 1
    row = db_rom_handler.get_rom_user(wished.id, admin_user.id)
    assert row is not None and row.wishlist is False
    assert db_rom_handler.get_rom_user(never.id, admin_user.id) is None
