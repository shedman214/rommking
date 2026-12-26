from pathlib import Path

import pytest
from fastapi import status
from fastapi.testclient import TestClient
from tests.factories import make_rom

from handler.media import bezels, page_art
from models.platform import Platform

PNG = b"\x89PNG\r\n\x1a\nfake"


def test_bezels_lists_the_game_borders(
    client: TestClient,
    access_token: str,
    platform: Platform,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(bezels, "RESOURCES_BASE_PATH", str(tmp_path))
    monkeypatch.setattr(page_art, "RESOURCES_BASE_PATH", str(tmp_path))
    rom = make_rom(platform, "Bloody Roar")
    for rel in (
        f"roms/{platform.id}/{rom.id}/bezel/custom.png",
        f"platform-bezels/{platform.slug}.png",
    ):
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / rel).write_bytes(PNG)

    response = client.get(
        f"/api/roms/{rom.id}/bezels",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_200_OK
    body = response.json()
    assert [b["key"] for b in body] == ["custom", "platform"]
    assert (
        body[0]["url"]
        .split("?")[0]
        .endswith(f"roms/{platform.id}/{rom.id}/bezel/custom.png")
    )


def test_bezels_404_for_an_unknown_game(client: TestClient, access_token: str):
    response = client.get(
        "/api/roms/999999/bezels",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND
