import pytest
from fastapi.testclient import TestClient
from tests.auth_helpers import hide, user_headers

from models.cheat_code import (
    CHEAT_BUTTONS_MAX_LENGTH,
    CHEAT_CODE_MAX_LENGTH,
    CHEAT_DESCRIPTION_MAX_LENGTH,
)
from models.permission import PermEntity
from models.rom import Rom
from models.user import User

PAYLOAD = {
    "title": "Extra lives",
    "code": "EXAMPLE-CODE",
    "category": "Lives",
    "version": "US",
    "favorite": False,
    "is_public": False,
    "description": "",
    "buttons": "",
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
        {"description": "a" * (CHEAT_DESCRIPTION_MAX_LENGTH + 1)},
        {"buttons": "a" * (CHEAT_BUTTONS_MAX_LENGTH + 1)},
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


def test_cheats_start_private_and_shared_ones_list_for_other_users(
    client: TestClient, admin_user: User, editor_user: User, rom: Rom
):
    url = f"/api/roms/{rom.id}/cheat-codes"
    owner = user_headers(editor_user)
    other = user_headers(admin_user)
    default = {k: v for k, v in PAYLOAD.items() if k != "is_public"}
    private = client.post(url, json=default, headers=owner).json()
    assert private["is_public"] is False
    shared = client.post(
        url, json=PAYLOAD | {"code": "SHARED", "is_public": True}, headers=owner
    ).json()

    listed = client.get(f"{url}/shared", headers=other)
    assert listed.status_code == 200
    assert listed.headers["cache-control"] == "no-store"
    assert listed.json() == [
        {
            "id": shared["id"],
            "title": PAYLOAD["title"],
            "code": "SHARED",
            "category": PAYLOAD["category"],
            "version": PAYLOAD["version"],
            "owner": editor_user.username,
            "description": "",
            "buttons": "",
        }
    ]
    # The owner sees their own codes in their vault, not in the shared list.
    assert client.get(f"{url}/shared", headers=owner).json() == []

    # Unsharing one code takes it off the shared list.
    item = f"{url}/{shared['id']}"
    client.put(item, json=PAYLOAD | {"code": "SHARED"}, headers=owner)
    assert client.get(f"{url}/shared", headers=other).json() == []


def test_sharing_switch_covers_every_game_and_only_the_callers_codes(
    client: TestClient, admin_user: User, editor_user: User, rom: Rom, second_rom: Rom
):
    owner = user_headers(editor_user)
    other = user_headers(admin_user)
    for game in (rom, second_rom):
        client.post(f"/api/roms/{game.id}/cheat-codes", json=PAYLOAD, headers=owner)
    client.post(f"/api/roms/{rom.id}/cheat-codes", json=PAYLOAD, headers=other)

    shared = client.put(
        "/api/roms/cheat-codes/sharing", json={"is_public": True}, headers=owner
    )
    assert shared.status_code == 200
    assert shared.json() == {"updated": 2}
    for game in (rom, second_rom):
        codes = client.get(f"/api/roms/{game.id}/cheat-codes", headers=owner).json()
        assert [code["is_public"] for code in codes] == [True]
        listed = client.get(f"/api/roms/{game.id}/cheat-codes/shared", headers=other)
        assert [code["owner"] for code in listed.json()] == [editor_user.username]
    # The other user's code was not touched.
    mine = client.get(f"/api/roms/{rom.id}/cheat-codes", headers=other).json()
    assert [code["is_public"] for code in mine] == [False]

    again = client.put(
        "/api/roms/cheat-codes/sharing", json={"is_public": True}, headers=owner
    )
    assert again.json() == {"updated": 0}
    off = client.put(
        "/api/roms/cheat-codes/sharing", json={"is_public": False}, headers=owner
    )
    assert off.json() == {"updated": 2}
    listed = client.get(f"/api/roms/{rom.id}/cheat-codes/shared", headers=other)
    assert listed.json() == []


def test_shared_cheats_respect_game_visibility(
    client: TestClient, admin_user: User, editor_user: User, rom: Rom
):
    url = f"/api/roms/{rom.id}/cheat-codes"
    client.post(
        url, json=PAYLOAD | {"is_public": True}, headers=user_headers(admin_user)
    )
    hide(PermEntity.ROMS, rom.id, user_id=editor_user.id)
    assert (
        client.get(f"{url}/shared", headers=user_headers(editor_user)).status_code
        == 404
    )


def test_libretro_cheats_pick_the_exact_version(
    client: TestClient, editor_user: User, rom: Rom, monkeypatch
):
    from endpoints.roms import cheat_codes as module
    from handler.metadata import meta_libretro_handler

    listing = ["test_rom (World).cht", "test_rom.cht", "other.cht"]

    async def fake_listing(system):
        assert system == "Sega - Mega Drive - Genesis"
        return listing

    async def fake_file(system, name, names):
        assert name in names
        return f'cheats = 1\ncheat0_desc = "{name}"\ncheat0_code = "AAAA-BBBB"\n'

    monkeypatch.setattr(
        meta_libretro_handler,
        "get_platform",
        lambda slug: {"slug": slug, "libretro_slug": "Sega - Mega Drive - Genesis"},
    )
    monkeypatch.setattr(module, "libretro_listing", fake_listing)
    monkeypatch.setattr(module, "libretro_file", fake_file)
    url = f"/api/roms/{rom.id}/cheat-codes/libretro"
    headers = user_headers(editor_user)
    found = client.get(url, headers=headers)
    assert found.status_code == 200, found.text
    body = found.json()
    assert body["matches"][0] == "test_rom.cht"
    assert body["name"] == "test_rom.cht"
    assert 'cheat0_desc = "test_rom.cht"' in body["content"]
    other = client.get(url, params={"name": "test_rom (World).cht"}, headers=headers)
    assert other.json()["name"] == "test_rom (World).cht"
    # A name outside the listing falls back to the best match.
    odd = client.get(url, params={"name": "../x.cht"}, headers=headers)
    assert odd.json()["name"] == "test_rom.cht"
    hide(PermEntity.ROMS, rom.id, user_id=editor_user.id)
    assert client.get(url, headers=user_headers(editor_user)).status_code == 404


def test_libretro_cheats_without_a_libretro_system(
    client: TestClient, editor_user: User, rom: Rom
):
    url = f"/api/roms/{rom.id}/cheat-codes/libretro"
    body = client.get(url, headers=user_headers(editor_user)).json()
    assert body == {"system": None, "matches": [], "name": None, "content": None}


def test_cheat_page_import_statuses(client: TestClient, editor_user: User, monkeypatch):
    from endpoints.roms import cheat_codes as module
    from handler.cheat_sources import CheatSourceBusy, CheatSourceError

    url = "/api/roms/cheat-codes/page"
    headers = user_headers(editor_user)
    unsupported = client.post(
        url, json={"url": "https://gamefaqs.gamespot.com/pc/1/cheats"}, headers=headers
    )
    assert unsupported.status_code == 422

    async def ok(link):
        return link, "<html><h3>Debug</h3></html>"

    monkeypatch.setattr(module, "fetch_cheat_page", ok)
    page = client.post(
        url, json={"url": "https://www.cheatcc.com/a.html"}, headers=headers
    )
    assert page.status_code == 200
    assert page.json() == {
        "url": "https://www.cheatcc.com/a.html",
        "html": "<html><h3>Debug</h3></html>",
    }

    async def busy(link):
        raise CheatSourceBusy(12)

    monkeypatch.setattr(module, "fetch_cheat_page", busy)
    waited = client.post(
        url, json={"url": "https://gamehacking.org/game/1"}, headers=headers
    )
    assert waited.status_code == 429
    assert waited.headers["retry-after"] == "12"

    async def broken(link):
        raise CheatSourceError("The site answered 503")

    monkeypatch.setattr(module, "fetch_cheat_page", broken)
    failed = client.post(
        url, json={"url": "https://gamehacking.org/game/1"}, headers=headers
    )
    assert failed.status_code == 502


def test_cheats_keep_what_they_do_and_their_buttons(
    client: TestClient, admin_user: User, editor_user: User, rom: Rom
):
    url = f"/api/roms/{rom.id}/cheat-codes"
    owner = user_headers(editor_user)
    # Older clients leave both out; they start empty.
    legacy = {k: v for k, v in PAYLOAD.items() if k not in ("description", "buttons")}
    plain = client.post(url, json=legacy, headers=owner).json()
    assert (plain["description"], plain["buttons"]) == ("", "")

    explained = PAYLOAD | {
        "description": "  Full life all the time.  ",
        "buttons": " Up, Down, Square ",
        "is_public": True,
    }
    entry = client.post(url, json=explained, headers=owner).json()
    assert entry["description"] == "Full life all the time."
    assert entry["buttons"] == "Up, Down, Square"
    shared = client.get(f"{url}/shared", headers=user_headers(admin_user)).json()
    assert [(c["description"], c["buttons"]) for c in shared] == [
        ("Full life all the time.", "Up, Down, Square")
    ]
