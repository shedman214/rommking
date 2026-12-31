import json
from typing import Any

from fastapi import status
from fastapi.testclient import TestClient
from tests.auth_helpers import user_headers
from tests.factories import make_platform, make_rom

from handler.database import db_rom_handler
from handler.metadata_history import manual_diff
from models.platform import Platform
from models.rom import MEDIA_OVERRIDES_KEY, Rom
from models.user import User


# A media folder override as uploads store it; never part of the history.
_LOGO = {
    "logo": {
        "file_path": "roms/test/logo.png",
        "file_size_bytes": 10,
        "last_modified": 1767225600,
    }
}


def _manual(rom_id: int) -> dict[str, Any]:
    rom = db_rom_handler.get_rom(rom_id)
    assert rom is not None
    return dict(rom.manual_metadata or {})


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _edit(
    client: TestClient, token: str, rom_id: int, manual: dict[str, Any]
) -> None:
    response = client.put(
        f"/api/roms/{rom_id}",
        data={"raw_manual_metadata": json.dumps(manual)},
        headers=_auth(token),
    )
    assert response.status_code == status.HTTP_200_OK, response.text


def test_manual_diff_ignores_media_overrides_and_empty_values():
    before, after = manual_diff(
        {"genres": ["Sports"], "franchises": [], MEDIA_OVERRIDES_KEY: {"a": 1}},
        {"genres": ["Racing"], MEDIA_OVERRIDES_KEY: {"b": 2}},
    )
    assert before == {"genres": ["Sports"]}
    assert after == {"genres": ["Racing"]}


def test_edits_are_listed_and_can_be_undone(
    client: TestClient, access_token: str, rom: Rom
):
    _edit(client, access_token, rom.id, {"genres": ["Sports"]})
    _edit(client, access_token, rom.id, {"genres": ["Sports", "Racing"]})

    response = client.get("/api/metadata-manager/history", headers=_auth(access_token))
    assert response.status_code == status.HTTP_200_OK
    latest = response.json()["items"][0]
    assert latest["rom_id"] == rom.id
    assert latest["fields"] == ["genres"]
    assert latest["before"] == {"genres": ["Sports"]}
    assert latest["after"] == {"genres": ["Sports", "Racing"]}
    assert latest["source"] == "edit"

    undo = client.post(
        f"/api/metadata-manager/history/{latest['id']}/undo",
        headers=_auth(access_token),
    )
    assert undo.status_code == status.HTTP_200_OK, undo.text
    assert _manual(rom.id)["genres"] == ["Sports"]

    items = client.get(
        "/api/metadata-manager/history", headers=_auth(access_token)
    ).json()["items"]
    assert items[0]["source"] == "undo"
    assert items[0]["undo_of"] == latest["id"]
    assert next(i for i in items if i["id"] == latest["id"])["undone"] is True

    again = client.post(
        f"/api/metadata-manager/history/{latest['id']}/undo",
        headers=_auth(access_token),
    )
    assert again.status_code == status.HTTP_409_CONFLICT


def test_undo_refuses_a_game_changed_since(
    client: TestClient, access_token: str, rom: Rom
):
    _edit(client, access_token, rom.id, {"genres": ["Sports"]})
    first = client.get(
        "/api/metadata-manager/history", headers=_auth(access_token)
    ).json()["items"][0]
    _edit(client, access_token, rom.id, {"genres": ["Puzzle"]})

    response = client.post(
        f"/api/metadata-manager/history/{first['id']}/undo",
        headers=_auth(access_token),
    )
    assert response.status_code == status.HTTP_409_CONFLICT
    assert _manual(rom.id)["genres"] == ["Puzzle"]


def test_undo_keeps_media_overrides(client: TestClient, access_token: str, rom: Rom):
    _edit(client, access_token, rom.id, {"franchises": ["Pocket"]})
    db_rom_handler.update_rom(
        rom.id,
        {
            "manual_metadata": {
                "franchises": ["Pocket"],
                MEDIA_OVERRIDES_KEY: _LOGO,
            }
        },
    )
    change = client.get(
        "/api/metadata-manager/history", headers=_auth(access_token)
    ).json()["items"][0]
    response = client.post(
        f"/api/metadata-manager/history/{change['id']}/undo",
        headers=_auth(access_token),
    )
    assert response.status_code == status.HTTP_200_OK, response.text
    manual = _manual(rom.id)
    assert "franchises" not in manual
    assert manual[MEDIA_OVERRIDES_KEY] == _LOGO


def test_metadata_manager_is_for_administrators(client: TestClient, editor_user: User):
    for method, path in (
        ("get", "/api/metadata-manager/history"),
        ("get", "/api/metadata-manager/suggestions"),
        ("get", "/api/metadata-manager/export"),
    ):
        response = getattr(client, method)(path, headers=user_headers(editor_user))
        assert response.status_code == status.HTTP_403_FORBIDDEN


def test_suggestions_come_from_the_same_game_or_its_series(
    client: TestClient, access_token: str, platform: Platform
):
    other = make_platform("other-console", name="Other console")
    original = make_rom(platform, "Pocket Quest (USA)")
    port = make_rom(other, "Pocket Quest (Europe)")
    sequel = make_rom(platform, "Pocket Quest II: The Return")
    db_rom_handler.update_rom(
        original.id,
        {"manual_metadata": {"genres": ["Role-playing (RPG)"], "age_ratings": ["E"]}},
    )

    genres = client.get(
        "/api/metadata-manager/suggestions?field=genres",
        headers=_auth(access_token),
    ).json()
    found = {item["id"]: item for item in genres["items"]}
    assert found[port.id]["values"] == ["Role-playing (RPG)"]
    assert found[port.id]["reason"] == "same-game"
    assert found[sequel.id]["reason"] == "series"

    ratings = client.get(
        "/api/metadata-manager/suggestions?field=age_ratings",
        headers=_auth(access_token),
    ).json()
    rated = {item["id"] for item in ratings["items"]}
    assert port.id in rated
    assert sequel.id not in rated

    applied = client.post(
        "/api/metadata-manager/suggestions/apply",
        json={
            "items": [
                {
                    "rom_id": port.id,
                    "field": "genres",
                    "values": ["Role-playing (RPG)"],
                },
                {"rom_id": original.id, "field": "genres", "values": ["Other"]},
            ]
        },
        headers=_auth(access_token),
    ).json()
    assert applied == {"saved": 1, "skipped": 1}
    assert _manual(port.id)["genres"] == [
        "Role-playing (RPG)"
    ]
    assert _manual(original.id)["genres"] == [
        "Role-playing (RPG)"
    ]


def test_suggestions_reject_unknown_fields(client: TestClient, access_token: str):
    response = client.get(
        "/api/metadata-manager/suggestions?field=summary",
        headers=_auth(access_token),
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST


def test_export_and_import_round_trip(
    client: TestClient, access_token: str, rom: Rom, second_rom: Rom
):
    db_rom_handler.update_rom(
        rom.id,
        {
            "manual_metadata": {
                "genres": ["Sports"],
                MEDIA_OVERRIDES_KEY: _LOGO,
            }
        },
    )
    backup = client.get("/api/metadata-manager/export", headers=_auth(access_token))
    assert backup.status_code == status.HTTP_200_OK
    body = backup.json()
    assert body["format"] == "romking-metadata"
    games = {g["id"]: g for g in body["games"]}
    assert games[rom.id]["manual_metadata"] == {"genres": ["Sports"]}
    assert second_rom.id not in games

    db_rom_handler.update_rom(
        rom.id,
        {
            "manual_metadata": {
                "genres": ["Puzzle"],
                MEDIA_OVERRIDES_KEY: _LOGO,
            }
        },
    )
    body["games"].append(
        {"platform_slug": "nowhere", "fs_name": "gone.zip", "manual_metadata": {}}
    )
    preview = client.post(
        "/api/metadata-manager/import", json=body, headers=_auth(access_token)
    ).json()
    assert preview["changed"] == 1
    assert preview["unmatched"] == 1
    assert preview["applied"] == 0
    assert preview["items"][0]["fields"] == ["genres"]
    assert _manual(rom.id)["genres"] == ["Puzzle"]

    done = client.post(
        "/api/metadata-manager/import?apply=true",
        json=body,
        headers=_auth(access_token),
    ).json()
    assert done["applied"] == 1
    manual = _manual(rom.id)
    assert manual["genres"] == ["Sports"]
    assert manual[MEDIA_OVERRIDES_KEY] == _LOGO

    history = client.get(
        "/api/metadata-manager/history", headers=_auth(access_token)
    ).json()["items"]
    assert history[0]["source"] == "import"


def test_import_rejects_other_files(client: TestClient, access_token: str):
    response = client.post(
        "/api/metadata-manager/import",
        json={"format": "something-else", "version": 1, "games": []},
        headers=_auth(access_token),
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
