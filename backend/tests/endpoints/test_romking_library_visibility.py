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


def test_ra_diagnostics_are_visible_and_file_backed(
    client, editor_user, platform, mocker
):
    mocker.patch("endpoints.library_health.has_page_art", return_value=(True, True))
    unlinked = make_rom(platform, "Hash only", ra_hash="a" * 32)
    no_hash = make_rom(platform, "Link only", ra_id=123)
    hidden = make_rom(platform, "Hidden hash", ra_hash="b" * 32)
    matched = make_rom(
        platform, "Both", ra_id=456, ra_hash="c" * 32, ra_metadata={"hash_match": True}
    )
    unconfirmed = make_rom(
        platform,
        "Unconfirmed",
        ra_id=457,
        ra_hash="e" * 32,
        ra_metadata={"hash_match": False},
    )
    unknown = make_rom(platform, "Unknown", ra_id=458, ra_hash="f" * 32)
    hidden_match = make_rom(
        platform,
        "Hidden match",
        ra_id=459,
        ra_hash="1" * 32,
        ra_metadata={"hash_match": True},
    )
    hide(PermEntity.ROMS, hidden_match.id, user_id=editor_user.id)
    missing = make_rom(platform, "Missing file", ra_hash="d" * 32, missing_from_fs=True)
    physical = make_rom(platform, "Physical", is_physical=True, ra_id=789)
    no_metadata = make_rom(platform, "Neither")
    hide(PermEntity.ROMS, hidden.id, user_id=editor_user.id)
    response = client.get("/api/library-health", headers=user_headers(editor_user))
    assert response.status_code == 200
    body = response.json()
    hash_ids = {item["id"] for item in body["ra_hash_unlinked"]["items"]}
    link_ids = {item["id"] for item in body["ra_link_no_hash"]["items"]}
    unknown_ids = {item["id"] for item in body["ra_hash_unconfirmed"]["items"]}
    assert {unconfirmed.id, unknown.id} <= unknown_ids
    assert not {matched.id, hidden_match.id, unlinked.id, no_hash.id} & unknown_ids
    assert body["ra_hash_confirmed"] == 1
    assert unlinked.id in hash_ids
    assert no_hash.id in link_ids
    assert unlinked.id not in link_ids
    assert no_hash.id not in hash_ids
    assert not {hidden.id, matched.id, missing.id, physical.id, no_metadata.id} & (
        hash_ids | link_ids
    )
