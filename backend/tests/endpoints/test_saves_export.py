"""rommking: download your saves as one zip (GET /api/rommking/saves/export)."""

import io
import zipfile
from pathlib import Path

from fastapi import status
from tests.auth_helpers import bearer, hide
from tests.factories import make_rom, make_save

from models.permission import PermEntity
from models.platform import Platform
from models.user import User
from models.assets import Save

URL = "/api/rommking/saves/export"


def _write(assets: Path, save: Save, data: bytes) -> None:
    path = assets / save.full_path
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def _zip(response) -> dict[str, bytes]:
    assert response.status_code == status.HTTP_200_OK
    assert response.headers["cache-control"] == "no-store"
    with zipfile.ZipFile(io.BytesIO(response.content)) as zf:
        files = {name: zf.read(name) for name in zf.namelist()}
    files.pop("manifest.json")
    return files


def test_zip_holds_your_newest_save_per_game_with_readable_names(
    client,
    assets_dir: Path,
    viewer_access_token: str,
    viewer_user: User,
    admin_user: User,
    platform: Platform,
):
    rom = make_rom(platform, "Pokemon Yellow", fs_stem="Pokemon Yellow (USA)")
    old = make_save(rom, viewer_user, "Pokemon Yellow (USA) [2026-12-01].srm")
    new = make_save(rom, viewer_user, "Pokemon Yellow (USA) [2026-12-02].srm")
    theirs = make_save(rom, admin_user, "Pokemon Yellow (USA) [2026-12-03].srm")
    _write(assets_dir, old, b"old")
    _write(assets_dir, new, b"new")
    _write(assets_dir, theirs, b"someone else")

    response = client.get(URL, headers=bearer(viewer_access_token))

    assert response.headers["content-type"] == "application/zip"
    assert viewer_user.username in response.headers["content-disposition"]
    assert _zip(response) == {f"{platform.fs_slug}/Pokemon Yellow (USA).srm": b"new"}


def test_hidden_games_and_missing_files_are_left_out(
    client,
    assets_dir: Path,
    viewer_access_token: str,
    viewer_user: User,
    platform: Platform,
):
    shown = make_rom(platform, "Shown", fs_stem="Shown")
    hidden = make_rom(platform, "Hidden", fs_stem="Hidden")
    gone = make_rom(platform, "Gone", fs_stem="Gone")
    _write(assets_dir, make_save(shown, viewer_user, "Shown.srm"), b"a")
    _write(assets_dir, make_save(hidden, viewer_user, "Hidden.srm"), b"b")
    make_save(gone, viewer_user, "Gone.srm")  # no file on disk
    hide(PermEntity.ROMS, hidden.id, user_id=viewer_user.id)

    response = client.get(URL, headers=bearer(viewer_access_token))

    assert list(_zip(response)) == [f"{platform.fs_slug}/Shown.srm"]


def test_no_saves_gives_an_empty_zip(
    client, assets_dir: Path, viewer_access_token: str
):
    assert _zip(client.get(URL, headers=bearer(viewer_access_token))) == {}


def test_requires_sign_in(client):
    assert client.get(URL).status_code == status.HTTP_401_UNAUTHORIZED
