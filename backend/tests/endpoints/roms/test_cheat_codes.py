import pytest
from fastapi.testclient import TestClient
from tests.auth_helpers import hide, user_headers

from models.cheat_code import CHEAT_CODE_MAX_LENGTH
from models.permission import PermEntity
from models.rom import Rom
from models.user import User

PAYLOAD = {
    "title": "Extra lives",
    "code": "EXAMPLE-CODE",
    "category": "Lives",
    "version": "US",
    "favorite": False,
}


def test_private_cheats_persist_and_are_scoped_to_owner_and_game(
    client: TestClient, admin_user: User, editor_user: User, rom: Rom, second_rom: Rom
):
    url = f"/api/roms/{rom.id}/cheat-codes"
    owner = user_headers(editor_user)
    other = user_headers(admin_user)
    created = client.post(url, json=PAYLOAD, headers=owner)
    assert created.status_code == 200
    entry = created.json()
    item = f"{url}/{entry['id']}"
    listed = client.get(url, headers=owner)
    assert listed.json() == [entry]
    assert listed.headers["cache-control"] == "no-store"
    assert client.get(url, headers=other).json() == []

    changed = PAYLOAD | {"favorite": True, "code": "NEW-CODE"}
    assert client.put(item, json=changed, headers=other).status_code == 404
    assert client.delete(item, headers=other).status_code == 404
    wrong_game = f"/api/roms/{second_rom.id}/cheat-codes/{entry['id']}"
    assert client.put(wrong_game, json=changed, headers=owner).status_code == 404
    assert client.delete(wrong_game, headers=owner).status_code == 404
    assert client.put(item, json=changed, headers=owner).json() == changed | {
        "id": entry["id"]
    }
    assert client.get(url, headers=owner).json()[0]["favorite"] is True
    assert client.delete(item, headers=owner).status_code == 200
    assert client.get(url, headers=owner).json() == []
    assert client.delete(item, headers=owner).status_code == 404


def test_hidden_rom_rejects_all_cheat_routes(
    client: TestClient, editor_user: User, rom: Rom
):
    url = f"/api/roms/{rom.id}/cheat-codes"
    headers = user_headers(editor_user)
    created = client.post(url, json=PAYLOAD, headers=headers)
    assert created.status_code == 200
    item = f"{url}/{created.json()['id']}"
    hide(PermEntity.ROMS, rom.id, user_id=editor_user.id)
    headers = user_headers(editor_user)
    assert client.get(url, headers=headers).status_code == 404
    assert client.post(url, json=PAYLOAD, headers=headers).status_code == 404
    assert client.put(item, json=PAYLOAD, headers=headers).status_code == 404
    assert client.delete(item, headers=headers).status_code == 404


@pytest.mark.parametrize(
    "payload",
    [
        {"title": " "},
        {"code": ""},
        {"code": "a" * (CHEAT_CODE_MAX_LENGTH + 1)},
    ],
)
def test_cheat_payload_validation(
    client: TestClient, editor_user: User, rom: Rom, payload: dict[str, str]
):
    response = client.post(
        f"/api/roms/{rom.id}/cheat-codes",
        json=PAYLOAD | payload,
        headers=user_headers(editor_user),
    )
    assert response.status_code == 422
