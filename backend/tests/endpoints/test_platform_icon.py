"""RomKing: per-folder platform icons (PUT/DELETE /platforms/{id}/page-art/icon)."""

from io import BytesIO

import pytest
from fastapi import status
from PIL import Image
from tests.auth_helpers import user_headers

from handler.media import page_art


def _png() -> bytes:
    buf = BytesIO()
    Image.new("RGBA", (300, 200), (255, 0, 0, 255)).save(buf, "PNG")
    return buf.getvalue()


@pytest.fixture
def resources(tmp_path, monkeypatch):
    monkeypatch.setattr(page_art, "RESOURCES_BASE_PATH", str(tmp_path))
    return tmp_path


def test_admin_sets_and_removes_platform_icon(client, admin_user, platform, resources):
    headers = user_headers(admin_user)
    url = f"/api/platforms/{platform.id}/page-art/icon"

    got = client.get(f"/api/platforms/{platform.id}", headers=headers).json()
    assert got["custom_icon_url"] is None

    res = client.put(
        url, headers=headers, files={"image": ("i.png", _png(), "image/png")}
    )
    assert res.status_code == status.HTTP_204_NO_CONTENT
    saved = resources / page_art.platform_icon_path(platform.id)
    with Image.open(saved) as im:
        assert max(im.size) <= 256

    got = client.get(f"/api/platforms/{platform.id}", headers=headers).json()
    assert got["custom_icon_url"] and "platform-icons/" in got["custom_icon_url"]

    assert client.delete(url, headers=headers).status_code == status.HTTP_204_NO_CONTENT
    assert client.delete(url, headers=headers).status_code == status.HTTP_404_NOT_FOUND


def test_viewer_cannot_set_platform_icon(client, viewer_user, platform, resources):
    res = client.put(
        f"/api/platforms/{platform.id}/page-art/icon",
        headers=user_headers(viewer_user),
        files={"image": ("i.png", _png(), "image/png")},
    )
    assert res.status_code == status.HTTP_403_FORBIDDEN


def test_platform_icon_needs_an_image(client, admin_user, platform, resources):
    res = client.put(
        f"/api/platforms/{platform.id}/page-art/icon", headers=user_headers(admin_user)
    )
    assert res.status_code == status.HTTP_400_BAD_REQUEST
