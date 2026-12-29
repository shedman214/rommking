from fastapi import status
from fastapi.testclient import TestClient
from tests.auth_helpers import hide, user_headers
from tests.factories import make_firmware, make_platform, make_rom

from handler.compatibility import record_launch, record_launch_safely
from handler.database import db_rom_handler
from models.permission import PermEntity
from models.rom import Rom
from models.user import User


def _get(client: TestClient, token: str, rom_id: int):
    return client.get(
        f"/api/roms/{rom_id}/compatibility",
        headers={"Authorization": f"Bearer {token}"},
    )


def test_a_new_game_has_no_launches_and_needs_no_bios(
    client: TestClient, access_token: str, rom: Rom
):
    response = _get(client, access_token, rom.id)
    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {
        "achievements": "none",
        "bios": "not_needed",
        "last_launch": None,
    }


def test_achievements_need_a_confirmed_hash_to_count_as_supported(
    client: TestClient, access_token: str, rom: Rom
):
    db_rom_handler.update_rom(rom.id, {"ra_id": 42, "ra_hash": "abc"})
    assert _get(client, access_token, rom.id).json()["achievements"] == "linked"

    db_rom_handler.update_rom(rom.id, {"ra_metadata": {"hash_match": True}})
    assert _get(client, access_token, rom.id).json()["achievements"] == "supported"


def test_bios_platforms_report_missing_until_firmware_is_present(
    client: TestClient, access_token: str, admin_user: User
):
    psx = make_platform("psx")
    game = make_rom(psx, "Some PS1 Game")
    assert _get(client, access_token, game.id).json()["bios"] == "missing"

    make_firmware(psx, "scph1001.bin")
    assert _get(client, access_token, game.id).json()["bios"] == "ok"


def test_failures_count_only_since_the_last_good_launch(
    client: TestClient, access_token: str, admin_user: User, rom: Rom
):
    record_launch(rom.id, admin_user.id, "test", False, "core crashed")
    record_launch(rom.id, admin_user.id, "test", True)
    record_launch(rom.id, admin_user.id, "test", False, "missing bios")
    record_launch(rom.id, admin_user.id, "test", False, "still missing bios")

    last = _get(client, access_token, rom.id).json()["last_launch"]
    assert last["ok"] is False
    assert last["detail"] == "still missing bios"
    assert last["failures_since_success"] == 2


def test_a_record_for_a_missing_game_does_not_raise():
    record_launch_safely(999999, None, "test", False, "gone")


def test_hidden_game_is_404(client: TestClient, editor_user: User, rom: Rom):
    hide(PermEntity.ROMS, rom.id, user_id=editor_user.id)
    response = client.get(
        f"/api/roms/{rom.id}/compatibility", headers=user_headers(editor_user)
    )
    assert response.status_code == status.HTTP_404_NOT_FOUND


def test_launch_failures_lists_games_whose_latest_launch_failed(
    client: TestClient,
    access_token: str,
    admin_user: User,
    rom: Rom,
    second_rom: Rom,
):
    record_launch(rom.id, admin_user.id, "test", False, "boom")
    record_launch(rom.id, admin_user.id, "test", False, "boom again")
    record_launch(second_rom.id, admin_user.id, "test", False, "boom")
    record_launch(second_rom.id, admin_user.id, "test", True)

    response = client.get(
        "/api/compatibility/launch-failures",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert response.status_code == status.HTTP_200_OK
    rows = response.json()
    assert [r["rom_id"] for r in rows] == [rom.id]
    assert rows[0]["failures"] == 2
    assert rows[0]["detail"] == "boom again"


def test_launch_failures_is_for_admins(client: TestClient, editor_user: User):
    response = client.get(
        "/api/compatibility/launch-failures", headers=user_headers(editor_user)
    )
    assert response.status_code == status.HTTP_403_FORBIDDEN
