from datetime import timedelta
from unittest.mock import AsyncMock

from tests.auth_helpers import bearer

from handler.auth.base_handler import oauth_handler
from handler.database import db_notification_handler, db_rom_handler
from handler.socket_handler import socket_handler


def _token(user):
    return oauth_handler.create_access_token(
        data={
            "sub": user.username,
            "iss": "romm:oauth",
            "scopes": " ".join(user.oauth_scopes),
        },
        expires_delta=timedelta(minutes=5),
    )


def test_private_recommendation_and_acceptance(
    client, access_token, admin_user, editor_user, viewer_user, rom, mocker
):
    mocker.patch.object(socket_handler, "emit_to_user", AsyncMock())
    sender = bearer(access_token)
    recipient = bearer(_token(editor_user))
    outsider = bearer(_token(viewer_user))
    payload = {"rom_id": rom.id, "recipient_id": editor_user.id, "message": "Try this!"}
    response = client.post("/api/game-gifts", json=payload, headers=sender)
    assert response.status_code == 200, response.text
    gift = response.json()
    assert gift["status"] == "pending"
    assert gift["message"] == "Try this!"
    path = f"/api/game-gifts/{gift['id']}"
    assert (
        client.post("/api/game-gifts", json=payload, headers=sender).status_code == 409
    )
    assert client.get("/api/game-gifts", headers=sender).json() == [gift]
    assert client.get("/api/game-gifts", headers=recipient).json() == [gift]
    response = client.get("/api/game-gifts", headers=outsider)
    assert response.status_code in (200, 403)
    if response.status_code == 200:
        assert response.json() == []
    assert (
        client.patch(path, json={"status": "accepted"}, headers=sender).status_code
        == 404
    )
    assert (
        client.patch(path, json={"status": "completed"}, headers=recipient).status_code
        == 409
    )
    response = client.patch(path, json={"status": "accepted"}, headers=recipient)
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "accepted"
    rom_user = db_rom_handler.get_rom_user(rom.id, editor_user.id)
    assert rom_user is not None
    assert rom_user.wishlist
    assert (
        client.patch(path, json={"status": "playing"}, headers=recipient).status_code
        == 200
    )
    assert (
        client.patch(path, json={"status": "completed"}, headers=recipient).status_code
        == 200
    )
    [notice] = db_notification_handler.get_notifications(editor_user.id)
    assert notice.link == "/game-gifts"
    assert notice.data == {}
    assert notice.actor_id is None


def test_recommendation_rechecks_visibility(
    client, access_token, editor_user, rom, mocker
):
    from handler.auth.rom_visibility import RomVisibilityFilter

    mocker.patch.object(socket_handler, "emit_to_user", AsyncMock())
    sender = bearer(access_token)
    recipient = bearer(_token(editor_user))
    payload = {"rom_id": rom.id, "recipient_id": editor_user.id}
    response = client.post("/api/game-gifts", json=payload, headers=sender)
    assert response.status_code == 200, response.text
    gift_id = response.json()["id"]
    mocker.patch(
        "endpoints.game_gifts.get_rom_visibility_filter",
        return_value=RomVisibilityFilter(hidden_rom_ids=frozenset({rom.id})),
    )
    assert client.get("/api/game-gifts", headers=recipient).json() == []
    mocker.patch(
        "handler.auth.dependencies.get_rom_visibility_filter",
        return_value=RomVisibilityFilter(hidden_rom_ids=frozenset({rom.id})),
    )
    response = client.patch(
        f"/api/game-gifts/{gift_id}", json={"status": "accepted"}, headers=recipient
    )
    assert response.status_code == 404
    assert db_rom_handler.get_rom_user(rom.id, editor_user.id) is None


def test_cannot_send_game_hidden_from_recipient(
    client, access_token, admin_user, editor_user, rom, mocker
):
    from types import SimpleNamespace

    from handler.auth.rom_visibility import RomVisibilityFilter

    mocker.patch(
        "endpoints.game_gifts.resolve_permissions",
        return_value=SimpleNamespace(
            rom_visibility=RomVisibilityFilter(hidden_rom_ids=frozenset({rom.id}))
        ),
    )
    sender = bearer(access_token)
    recipients = client.get(f"/api/game-gifts/recipients/{rom.id}", headers=sender)
    assert recipients.status_code == 200
    assert recipients.json() == []
    payload = {"rom_id": rom.id, "recipient_id": editor_user.id}
    assert (
        client.post("/api/game-gifts", json=payload, headers=sender).status_code == 404
    )
    payload["recipient_id"] = admin_user.id
    assert (
        client.post("/api/game-gifts", json=payload, headers=sender).status_code == 404
    )
    assert db_notification_handler.get_notifications(editor_user.id) == []
