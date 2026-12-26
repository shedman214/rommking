import os
from pathlib import Path

import pytest
from tests.factories import make_rom, make_save

from models.platform import Platform
from models.user import User
from tasks.scheduled import export_saves as task


@pytest.fixture
def dirs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path]:
    assets = tmp_path / "assets"
    export = assets / "saves-export"
    monkeypatch.setattr(task, "ASSETS_BASE_PATH", str(assets))
    monkeypatch.setattr(task, "SAVES_EXPORT_PATH", str(export))
    return assets, export


def write(assets: Path, file_path: str, name: str, data: bytes) -> None:
    folder = assets / file_path
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_bytes(data)


def test_the_newest_save_is_exported_under_the_rom_file_name(
    dirs: tuple[Path, Path], admin_user: User, platform: Platform
):
    assets, export = dirs
    rom = make_rom(platform, "Pokemon Yellow", fs_stem="Pokemon Yellow (USA)")
    old = make_save(rom, admin_user, "Pokemon Yellow (USA) [2026-12-01].srm")
    new = make_save(rom, admin_user, "Pokemon Yellow (USA) [2026-12-02].srm")
    write(assets, old.file_path, old.file_name, b"old")
    write(assets, new.file_path, new.file_name, b"new")

    copied, removed = task.export_saves()

    dest = export / admin_user.username / platform.fs_slug / "Pokemon Yellow (USA).srm"
    assert dest.read_bytes() == b"new"
    assert (copied, removed) == (1, 0)
    # A second run with nothing changed copies nothing.
    assert task.export_saves() == (0, 0)


def test_an_export_whose_save_is_gone_is_removed(
    dirs: tuple[Path, Path], admin_user: User, platform: Platform
):
    _, export = dirs
    stale = export / admin_user.username / platform.fs_slug / "Deleted Game.srm"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"x")

    copied, removed = task.export_saves()

    assert (copied, removed) == (0, 1)
    assert not stale.exists()
    assert not os.path.exists(export / admin_user.username)
