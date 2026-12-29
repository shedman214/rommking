from tests.auth_helpers import hide, user_headers
from tests.factories import make_rom

from models.permission import PermEntity


def test_exact_duplicate_lists_ignore_hidden_copies(
    client, admin_user, viewer_user, platform
):
    digest = "a" * 40
    shown = make_rom(platform, "Shown Copy", sha1_hash=digest)
    hidden = make_rom(platform, "Hidden Copy", sha1_hash=digest)
    hide(PermEntity.ROMS, hidden.id, user_id=viewer_user.id)

    url = f"/api/roms/{shown.id}/exact-duplicates"
    response = client.get(url, headers=user_headers(viewer_user))
    assert response.status_code == 200
    assert response.json() == []
    groups = client.get("/api/duplicates/exact", headers=user_headers(viewer_user))
    assert groups.status_code == 200
    assert not any(shown.id in group or hidden.id in group for group in groups.json())

    admin = client.get(url, headers=user_headers(admin_user))
    assert admin.status_code == 200
    assert [item["rom_id"] for item in admin.json()] == [hidden.id]


def test_library_health_counts_only_visible_games(
    client, editor_user, platform, mocker
):
    mocker.patch("endpoints.library_health.has_page_art", return_value=(False, False))
    visible = make_rom(platform, "Visible Quest")
    hidden = make_rom(platform, "Hidden Quest")
    headers = user_headers(editor_user)
    url = "/api/library-health"
    before = client.get(url, headers=headers)
    assert before.status_code == 200

    hide(PermEntity.ROMS, hidden.id, user_id=editor_user.id)
    after = client.get(url, headers=headers)
    assert after.status_code == 200
    assert after.json()["total"] == before.json()["total"] - 1
    items = after.json()["no_page_art"]["items"]
    assert visible.id in {item["id"] for item in items}
    assert hidden.id not in {item["id"] for item in items}


def test_global_art_fetch_requires_admin(client, editor_user):
    response = client.post(
        "/api/library-health/fetch-page-art", headers=user_headers(editor_user)
    )
    assert response.status_code == 403
