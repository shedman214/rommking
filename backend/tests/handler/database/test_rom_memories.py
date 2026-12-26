from datetime import datetime, timezone

from sqlalchemy import select
from tests.factories import make_rom

from handler.database import db_rom_handler
from handler.database.base_handler import sync_session
from models.assets import Save, Screenshot, State
from models.platform import Platform
from models.rom import Rom, RomFile, RomUserStatus
from models.rom_memory import RomMemory
from models.user import User
from utils.datetime import to_utc

PLAYED = datetime(2026, 11, 2, 20, 30, tzinfo=timezone.utc)


def _file(rom: Rom, name: str, sha1: str | None, size: int = 100) -> RomFile:
    return RomFile(
        rom_id=rom.id,
        file_name=name,
        file_path=rom.fs_path,
        file_size_bytes=size,
        sha1_hash=sha1,
    )


def _played(rom: Rom, user: User) -> None:
    rom_user = db_rom_handler.get_rom_user(rom.id, user.id)
    assert rom_user is not None
    db_rom_handler.update_rom_user(
        rom_user.id,
        {"last_played": PLAYED, "rating": 9, "status": RomUserStatus.FINISHED},
    )


def _memories() -> list[RomMemory]:
    with sync_session.begin() as session:
        return list(session.scalars(select(RomMemory)).all())


def test_readding_a_deleted_game_brings_back_play_history_saves_and_screenshots(
    rom: Rom,
    platform: Platform,
    admin_user: User,
    save: Save,
    state: State,
    screenshot: Screenshot,
):
    db_rom_handler.sync_rom_files(rom.id, [_file(rom, "test_rom.zip", "aa11")])
    _played(rom, admin_user)

    db_rom_handler.delete_rom(rom.id)
    assert db_rom_handler.get_rom(rom.id) is None
    assert len(_memories()) == 1

    back = make_rom(platform, "test_rom", fs_stem="test_rom_renamed")
    db_rom_handler.sync_rom_files(back.id, [_file(back, "renamed.zip", "aa11")])

    rom_user = db_rom_handler.get_rom_user(back.id, admin_user.id)
    assert rom_user is not None
    assert rom_user.last_played and to_utc(rom_user.last_played) == PLAYED
    assert rom_user.rating == 9
    assert rom_user.status == RomUserStatus.FINISHED
    with sync_session.begin() as session:
        kept_save = session.get(Save, save.id)
        kept_state = session.get(State, state.id)
        assert kept_save is not None and kept_save.rom_id == back.id
        assert kept_state is not None and kept_state.rom_id == back.id
        screenshots = session.scalars(
            select(Screenshot).where(Screenshot.rom_id == back.id)
        ).all()
        assert [s.file_name for s in screenshots] == [screenshot.file_name]
    assert _memories() == []


def test_an_unhashed_file_comes_back_by_name_and_size(
    rom: Rom, platform: Platform, admin_user: User
):
    db_rom_handler.sync_rom_files(rom.id, [_file(rom, "test_rom.zip", None, 4096)])
    _played(rom, admin_user)
    db_rom_handler.delete_rom(rom.id)

    back = make_rom(platform, "other folder name")
    db_rom_handler.sync_rom_files(back.id, [_file(back, "test_rom.zip", None, 4096)])

    rom_user = db_rom_handler.get_rom_user(back.id, admin_user.id)
    assert rom_user is not None and rom_user.last_played
    assert to_utc(rom_user.last_played) == PLAYED


def test_a_different_game_does_not_take_the_memory(
    rom: Rom, platform: Platform, admin_user: User
):
    db_rom_handler.sync_rom_files(rom.id, [_file(rom, "test_rom.zip", "aa11")])
    _played(rom, admin_user)
    db_rom_handler.delete_rom(rom.id)

    other = make_rom(platform, "another game")
    db_rom_handler.sync_rom_files(other.id, [_file(other, "another.zip", "bb22")])

    assert db_rom_handler.get_rom_user(other.id, admin_user.id) is None
    assert len(_memories()) == 1


def test_a_game_nobody_touched_leaves_no_memory(platform: Platform):
    untouched = make_rom(platform, "never played")
    db_rom_handler.sync_rom_files(untouched.id, [_file(untouched, "np.zip", "cc33")])

    db_rom_handler.delete_rom(untouched.id)

    assert _memories() == []
