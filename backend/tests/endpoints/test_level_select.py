from fastapi import status
from fastapi.testclient import TestClient
from tests.factories import make_platform, make_rom

from models.platform import Platform


def series(name: str) -> dict[str, list[str]]:
    return {"collections": [name]}


def test_level_select_lists_the_rest_of_the_series(
    client: TestClient, access_token: str, platform: Platform
):
    gc = make_platform("ngc", name="GameCube")
    first = make_rom(platform, "Bloody Roar", igdb_id=1, igdb_metadata=series("BR"))
    second = make_rom(platform, "Bloody Roar 2", igdb_id=2, igdb_metadata=series("BR"))
    fury = make_rom(
        gc, "Bloody Roar: Primal Fury", igdb_id=3, igdb_metadata=series("BR")
    )
    # Another copy of this game, a missing entry and an unrelated game stay out.
    make_rom(
        gc, "Bloody Roar", fs_stem="BR (GC)", igdb_id=1, igdb_metadata=series("BR")
    )
    make_rom(
        platform,
        "Bloody Roar 3",
        igdb_id=4,
        igdb_metadata=series("BR"),
        missing_from_fs=True,
    )
    make_rom(platform, "Tekken", igdb_id=5, igdb_metadata=series("Tekken"))

    response = client.get(
        f"/api/roms/{first.id}/level-select",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_200_OK
    assert sorted(g["rom_id"] for g in response.json()) == sorted([second.id, fury.id])
    names = {g["rom_id"]: g["platform_name"] for g in response.json()}
    assert names[fury.id] == "GameCube"


def test_level_select_is_empty_outside_a_series(
    client: TestClient, access_token: str, platform: Platform
):
    rom = make_rom(platform, "Shenmue", igdb_id=9)

    response = client.get(
        f"/api/roms/{rom.id}/level-select",
        headers={"Authorization": f"Bearer {access_token}"},
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == []
