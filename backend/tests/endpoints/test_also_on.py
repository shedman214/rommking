from fastapi import status
from fastapi.testclient import TestClient
from tests.factories import make_platform, make_rom

from models.platform import Platform


def test_also_on_lists_the_same_game_on_other_platforms(
    client: TestClient, access_token: str, platform: Platform
):
    gc = make_platform("ngc", name="GameCube")
    gba = make_platform("gba", name="Game Boy Advance")
    taxi = make_rom(platform, "Crazy Taxi", igdb_id=1805)
    gc_taxi = make_rom(gc, "Crazy Taxi", fs_stem="Crazy Taxi (USA)", igdb_id=1805)
    gba_taxi = make_rom(gba, "Crazy Taxi Port", moby_id=77, igdb_id=None)
    make_rom(platform, "Crazy Taxi", fs_stem="Crazy Taxi (Europe)", igdb_id=1805)
    make_rom(gc, "Crazy Taxi 2", igdb_id=1806)
    make_rom(gba, "Crazy Taxi", fs_stem="gone", igdb_id=1805, missing_from_fs=True)

    response = client.get(
        f"/api/roms/{taxi.id}/also-on",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_200_OK
    assert [(a["platform_name"], a["rom_id"]) for a in response.json()] == [
        ("GameCube", gc_taxi.id)
    ]
    assert gba_taxi.id not in [a["rom_id"] for a in response.json()]


def test_also_on_matches_moby_id_and_exact_name(
    client: TestClient, access_token: str, platform: Platform
):
    gbc = make_platform("gbc", name="Game Boy Color")
    snes = make_platform("snes", name="Super Nintendo")
    wwf = make_rom(platform, "WWF Attitude", igdb_id=3643, moby_id=10)
    gbc_wwf = make_rom(gbc, "WWF Attitude", igdb_id=200414)
    snes_wwf = make_rom(snes, "WWF Attitude (Port)", moby_id=10)

    response = client.get(
        f"/api/roms/{wwf.id}/also-on",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_200_OK
    assert [a["rom_id"] for a in response.json()] == [gbc_wwf.id, snes_wwf.id]


def test_also_on_is_empty_for_a_game_on_one_platform(
    client: TestClient, access_token: str, platform: Platform
):
    rom = make_rom(platform, "Shenmue", igdb_id=1)

    response = client.get(
        f"/api/roms/{rom.id}/also-on",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == []
