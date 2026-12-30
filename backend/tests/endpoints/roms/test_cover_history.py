from io import BytesIO
from pathlib import Path

import pytest
from fastapi import status
from fastapi.testclient import TestClient
from PIL import Image

from handler.database import db_rom_handler
from handler.filesystem import fs_resource_handler
from handler.media import cover_history
from models.rom import Rom


def png(colour: str) -> bytes:
    buf = BytesIO()
    Image.new("RGB", (4, 6), colour).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def resources(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(fs_resource_handler, "base_path", tmp_path)
    return tmp_path


def upload(client: TestClient, token: str, rom: Rom, colour: str):
    return client.put(
        f"/api/roms/{rom.id}",
        headers={"Authorization": f"Bearer {token}"},
        files={"artwork": ("cover.png", png(colour), "image/png")},
    )


def history(client: TestClient, token: str, rom: Rom):
    return client.get(
        f"/api/roms/{rom.id}/cover-history",
        headers={"Authorization": f"Bearer {token}"},
    )


def top_left(data: bytes | Path) -> tuple[int, int, int]:
    with Image.open(data if isinstance(data, Path) else BytesIO(data)) as img:
        pixel = img.convert("RGB").getpixel((0, 0))
    assert isinstance(pixel, tuple)
    return (pixel[0], pixel[1], pixel[2])


def cover_bytes(resources: Path, rom: Rom) -> bytes:
    refreshed = db_rom_handler.get_rom(rom.id)
    assert refreshed is not None and refreshed.path_cover_l
    return (resources / refreshed.path_cover_l).read_bytes()


def test_replacing_a_cover_keeps_the_old_one(
    client: TestClient, access_token: str, rom: Rom, resources: Path
):
    assert upload(client, access_token, rom, "red").status_code == 200
    assert history(client, access_token, rom).json() == []

    assert upload(client, access_token, rom, "blue").status_code == 200
    kept = history(client, access_token, rom).json()
    assert len(kept) == 1
    assert set(kept[0]) == {"name", "url", "saved_at"}
    entry = cover_history.find(rom, kept[0]["name"])
    assert entry is not None
    assert top_left(entry.path) == (255, 0, 0)


def test_an_edit_that_leaves_the_cover_keeps_nothing(
    client: TestClient, access_token: str, rom: Rom, resources: Path
):
    upload(client, access_token, rom, "red")
    response = client.put(
        f"/api/roms/{rom.id}",
        headers={"Authorization": f"Bearer {access_token}"},
        data={"summary": "A new summary"},
    )
    assert response.status_code == status.HTTP_200_OK
    assert history(client, access_token, rom).json() == []


def test_removing_a_cover_keeps_it(
    client: TestClient, access_token: str, rom: Rom, resources: Path
):
    upload(client, access_token, rom, "red")
    response = client.put(
        f"/api/roms/{rom.id}?remove_cover=true",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert response.status_code == status.HTTP_200_OK
    assert len(history(client, access_token, rom).json()) == 1


def test_restoring_brings_the_cover_back_and_keeps_the_replaced_one(
    client: TestClient, access_token: str, rom: Rom, resources: Path
):
    upload(client, access_token, rom, "red")
    upload(client, access_token, rom, "blue")
    blue = cover_bytes(resources, rom)
    name = history(client, access_token, rom).json()[0]["name"]

    response = client.post(
        f"/api/roms/{rom.id}/cover-history/{name}/restore",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert response.status_code == status.HTTP_200_OK
    assert top_left(cover_bytes(resources, rom)) == (255, 0, 0)
    refreshed = db_rom_handler.get_rom(rom.id)
    assert refreshed is not None
    assert "url_cover" in (refreshed.locked_fields or [])
    kept = [cover_history.find(rom, e["name"]) for e in history(client, access_token, rom).json()]
    assert any(e is not None and e.path.read_bytes() == blue for e in kept)


def test_restoring_an_unknown_cover_is_not_found(
    client: TestClient, access_token: str, rom: Rom, resources: Path
):
    response = client.post(
        f"/api/roms/{rom.id}/cover-history/20261230T120000000000.png/restore",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_history_needs_sign_in(client: TestClient, rom: Rom):
    response = client.get(f"/api/roms/{rom.id}/cover-history")
    assert response.status_code == status.HTTP_401_UNAUTHORIZED
