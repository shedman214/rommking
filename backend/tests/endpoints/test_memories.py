"""rommking: Memories (GET /api/screenshots/memories, favourites, capture tags)."""

from io import BytesIO
from unittest import mock

from fastapi import status
from tests.auth_helpers import bearer, hide
from tests.factories import make_screenshot

from handler.database import db_screenshot_handler
from models.assets import Screenshot
from models.permission import PermEntity
from models.platform import Platform
from models.rom import Rom
from models.user import User


def _shot(rom: Rom, user: User, name: str, **overrides) -> Screenshot:
    fields = {"file_size_bytes": 10, "is_gallery": True} | overrides
    return make_screenshot(rom, user, f"{name}.png", **fields)


def _ids(response) -> list[int]:
    return [item["id"] for item in response.json()["items"]]


def test_mine_lists_own_gallery_shots_newest_first(
    client, access_token: str, rom: Rom, admin_user: User, editor_user: User
):
    _shot(rom, admin_user, "thumb", is_gallery=False)
    first = _shot(rom, admin_user, "first")
    second = _shot(rom, admin_user, "second", is_public=True)
    _shot(rom, editor_user, "theirs", is_public=True)

    response = client.get("/api/screenshots/memories", headers=bearer(access_token))

    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["total"] == 2
    assert set(_ids(response)) == {first.id, second.id}
    item = data["items"][0]
    assert item["rom_name"]
    assert item["platform_slug"] == rom.platform_slug
    assert item["username"] == admin_user.username


def test_community_lists_only_others_shared_shots(
    client, access_token: str, rom: Rom, admin_user: User, editor_user: User
):
    _shot(rom, admin_user, "mine", is_public=True)
    shared = _shot(rom, editor_user, "shared", is_public=True)
    _shot(rom, editor_user, "private")

    response = client.get(
        "/api/screenshots/memories?scope=community", headers=bearer(access_token)
    )

    assert response.status_code == status.HTTP_200_OK
    assert _ids(response) == [shared.id]


def test_hidden_rom_is_left_out(
    client,
    viewer_access_token: str,
    viewer_user: User,
    admin_user: User,
    rom: Rom,
):
    _shot(rom, admin_user, "shared", is_public=True)
    hide(PermEntity.ROMS, rom.id, user_id=viewer_user.id)

    response = client.get(
        "/api/screenshots/memories?scope=community",
        headers=bearer(viewer_access_token),
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"items": [], "total": 0}


def test_filters_favourites_kind_platform_and_paging(
    client, access_token: str, rom: Rom, platform: Platform, admin_user: User
):
    plain = _shot(rom, admin_user, "plain")
    star = _shot(rom, admin_user, "star", is_favorite=True)
    trophy = _shot(
        rom, admin_user, "trophy", memory_kind="achievement", memory_note="First Blood"
    )
    headers = bearer(access_token)

    favs = client.get("/api/screenshots/memories?favorites=true", headers=headers)
    assert _ids(favs) == [star.id]

    cheevos = client.get("/api/screenshots/memories?kind=achievement", headers=headers)
    assert _ids(cheevos) == [trophy.id]
    assert cheevos.json()["items"][0]["memory_note"] == "First Blood"

    same = client.get(
        f"/api/screenshots/memories?platform_id={platform.id}", headers=headers
    )
    assert same.json()["total"] == 3
    other = client.get(
        f"/api/screenshots/memories?platform_id={platform.id + 999}", headers=headers
    )
    assert other.json()["total"] == 0

    page = client.get("/api/screenshots/memories?limit=1&offset=1", headers=headers)
    assert page.json()["total"] == 3
    assert len(_ids(page)) == 1
    assert _ids(page)[0] in {plain.id, star.id, trophy.id}


def test_date_filter_uses_whole_days(
    client, access_token: str, rom: Rom, admin_user: User
):
    shot = _shot(rom, admin_user, "today")
    day = shot.created_at.date().isoformat()
    headers = bearer(access_token)

    same_day = client.get(
        f"/api/screenshots/memories?since={day}&until={day}", headers=headers
    )
    assert _ids(same_day) == [shot.id]

    before = client.get("/api/screenshots/memories?until=2000-01-01", headers=headers)
    assert before.json()["total"] == 0


def test_favourite_toggle_owner_only(
    client, access_token: str, rom: Rom, admin_user: User, editor_user: User
):
    mine = _shot(rom, admin_user, "mine")
    theirs = _shot(rom, editor_user, "theirs", is_public=True)
    headers = bearer(access_token)

    response = client.put(
        f"/api/screenshots/{mine.id}/favorite",
        json={"is_favorite": True},
        headers=headers,
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.json()["is_favorite"] is True
    refreshed = db_screenshot_handler.get_screenshot_by_id(mine.id)
    assert refreshed is not None and refreshed.is_favorite is True

    denied = client.put(
        f"/api/screenshots/{theirs.id}/favorite",
        json={"is_favorite": True},
        headers=headers,
    )
    assert denied.status_code == status.HTTP_404_NOT_FOUND


def _scanned(platform: Platform) -> Screenshot:
    return Screenshot(
        file_name="cap.png",
        file_name_no_tags="cap",
        file_name_no_ext="cap",
        file_extension="png",
        file_path=f"{platform.slug}/screenshots",
        file_size_bytes=100,
    )


@mock.patch(
    "endpoints.screenshots.fs_asset_handler.write_file", new_callable=mock.AsyncMock
)
@mock.patch("endpoints.screenshots.scan_screenshot", new_callable=mock.AsyncMock)
def test_upload_records_an_achievement_memory(
    mock_scan, _mock_write, client, access_token: str, rom: Rom, platform: Platform
):
    mock_scan.return_value = _scanned(platform)

    response = client.post(
        f"/api/screenshots?rom_id={rom.id}",
        files={"screenshotFile": ("cap.png", BytesIO(b"img"), "image/png")},
        data={"memory_kind": "achievement", "memory_note": "  Boss Down  "},
        headers=bearer(access_token),
    )

    assert response.status_code == status.HTTP_200_OK
    data = response.json()
    assert data["is_gallery"] is True
    assert data["is_public"] is False
    assert data["memory_kind"] == "achievement"
    assert data["memory_note"] == "Boss Down"


@mock.patch(
    "endpoints.screenshots.fs_asset_handler.write_file", new_callable=mock.AsyncMock
)
@mock.patch("endpoints.screenshots.scan_screenshot", new_callable=mock.AsyncMock)
def test_upload_rejects_an_unknown_memory_kind(
    mock_scan, mock_write, client, access_token: str, rom: Rom, platform: Platform
):
    mock_scan.return_value = _scanned(platform)

    response = client.post(
        f"/api/screenshots?rom_id={rom.id}",
        files={"screenshotFile": ("cap.png", BytesIO(b"img"), "image/png")},
        data={"memory_kind": "selfie"},
        headers=bearer(access_token),
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    mock_write.assert_not_called()
