from io import BytesIO
from unittest.mock import AsyncMock, patch

from fastapi import status
from fastapi.testclient import TestClient
from PIL import Image
from tests.factories import make_rom

from handler.database import db_rom_handler
from models.platform import Platform


def png() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (8, 8), "red").save(buf, format="PNG")
    return buf.getvalue()


def post_cover(client: TestClient, token: str, rom_id: int):
    return client.post(
        f"/api/roms/{rom_id}/cover-if-missing",
        headers={"Authorization": f"Bearer {token}"},
        files={"image": ("shot.png", png(), "image/png")},
    )


def test_screenshot_becomes_the_cover_of_a_game_without_one(
    client: TestClient, access_token: str, platform: Platform
):
    rom = make_rom(platform, "No Art Game", path_cover_l="", url_cover="")
    store = AsyncMock(return_value=("roms/1/cover/big.png", "roms/1/cover/small.png"))

    with patch("endpoints.rom_cover.fs_resource_handler.store_artwork", store):
        response = post_cover(client, access_token, rom.id)

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"set": True}
    updated = db_rom_handler.get_rom(rom.id)
    assert updated is not None
    assert updated.path_cover_l == "roms/1/cover/big.png"
    assert "url_cover" in (updated.locked_fields or [])


def test_a_game_with_a_cover_keeps_it(
    client: TestClient, access_token: str, platform: Platform
):
    rom = make_rom(
        platform, "Has Art", path_cover_l="roms/2/cover/big.png", url_cover=""
    )
    store = AsyncMock()

    with patch("endpoints.rom_cover.fs_resource_handler.store_artwork", store):
        response = post_cover(client, access_token, rom.id)

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"set": False}
    store.assert_not_called()


def test_a_request_without_a_screenshot_is_refused(
    client: TestClient, access_token: str, platform: Platform
):
    rom = make_rom(platform, "No Shot", path_cover_l="", url_cover="")

    response = client.post(
        f"/api/roms/{rom.id}/cover-if-missing",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    updated = db_rom_handler.get_rom(rom.id)
    assert updated is not None
    assert not updated.path_cover_l
