from datetime import timedelta

from tests.auth_helpers import bearer

from handler.auth.base_handler import oauth_handler


def _token(user):
    return oauth_handler.create_access_token(
        data={
            "sub": user.username,
            "iss": "romm:oauth",
            "scopes": " ".join(user.oauth_scopes),
        },
        expires_delta=timedelta(minutes=5),
    )


def test_game_update_history(client, access_token, editor_user, viewer_user, rom):
    admin = bearer(access_token)
    editor = bearer(_token(editor_user))
    viewer = bearer(_token(viewer_user))
    payload = {
        "rom_id": rom.id,
        "version": " v0.10.1 ",
        "title": "Roster update",
        "notes": ["New starting QBs", "  ", "Coin toss fix"],
        "released_on": "2027-01-01",
    }
    response = client.post("/api/game-updates", json=payload, headers=admin)
    assert response.status_code == 200, response.text
    created = response.json()
    assert created["version"] == "v0.10.1"
    assert created["notes"] == ["New starting QBs", "Coin toss fix"]

    older = {**payload, "version": "v0.10", "notes": [], "released_on": "2026-12-20"}
    assert (
        client.post("/api/game-updates", json=older, headers=admin).status_code == 200
    )

    # Anyone who can see the game reads its history, newest first.
    listed = client.get(f"/api/game-updates/rom/{rom.id}", headers=viewer).json()
    assert [item["version"] for item in listed] == ["v0.10.1", "v0.10"]

    # Only admins record or change versions, not editors or viewers.
    for other in (editor, viewer):
        assert (
            client.post("/api/game-updates", json=payload, headers=other).status_code
            == 403
        )

    path = f"/api/game-updates/{created['id']}"
    edit = {**payload, "notes": ["Rosters as of Dec 31"]}
    edit.pop("rom_id")
    response = client.put(path, json=edit, headers=admin)
    assert response.status_code == 200, response.text
    assert response.json()["notes"] == ["Rosters as of Dec 31"]

    assert client.put(path, json=edit, headers=editor).status_code == 403
    assert client.delete(path, headers=editor).status_code == 403
    assert client.delete(path, headers=viewer).status_code == 403
    assert client.delete(path, headers=admin).status_code == 200
    listed = client.get(f"/api/game-updates/rom/{rom.id}", headers=viewer).json()
    assert [item["version"] for item in listed] == ["v0.10"]
    assert client.delete(path, headers=admin).status_code == 404


def test_game_update_rejects_unknown_rom_and_blank_version(client, access_token, rom):
    admin = bearer(access_token)
    base = {"rom_id": rom.id, "version": "1.0", "released_on": "2027-01-01"}
    assert (
        client.post(
            "/api/game-updates", json={**base, "rom_id": 999999}, headers=admin
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/game-updates", json={**base, "version": "   "}, headers=admin
        ).status_code
        == 422
    )
    assert client.get("/api/game-updates/rom/999999", headers=admin).status_code == 404
