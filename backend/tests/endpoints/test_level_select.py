from typing import Any

from fastapi import status
from fastapi.testclient import TestClient
from tests.factories import make_platform, make_rom

from models.platform import Platform

# 1997, 1998 and 2002, in IGDB's seconds.
Y1997, Y1998, Y2002 = 868233600, 904608000, 1016496000


def series(name: str, released: int | None = None, **links: Any) -> dict[str, Any]:
    meta: dict[str, Any] = {"collections": [name], **links}
    if released is not None:
        meta["first_release_date"] = released
    return meta


def level_select(client: TestClient, token: str, rom_id: int) -> list[dict[str, Any]]:
    response = client.get(
        f"/api/roms/{rom_id}/level-select",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == status.HTTP_200_OK
    return list(response.json())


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
    assert sorted(g["rom_id"] for g in response.json()) == sorted(
        [first.id, second.id, fury.id]
    )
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


def test_level_select_reads_in_release_order_with_prequels_and_sequels(
    client: TestClient, access_token: str, platform: Platform
):
    first = make_rom(
        platform, "Bloody Roar", igdb_id=1, igdb_metadata=series("BR", Y1997)
    )
    second = make_rom(
        platform, "Bloody Roar 2", igdb_id=2, igdb_metadata=series("BR", Y1998)
    )
    fury = make_rom(
        platform,
        "Bloody Roar: Primal Fury",
        igdb_id=3,
        igdb_metadata=series("BR", Y2002),
    )

    games = level_select(client, access_token, second.id)

    assert [(g["rom_id"], g["relation"]) for g in games] == [
        (first.id, "prequel"),
        (second.id, "this_game"),
        (fury.id, "sequel"),
    ]
    assert [g["release_year"] for g in games] == [1997, 1998, 2002]


def test_an_igdb_link_names_the_relation_and_reaches_outside_the_series(
    client: TestClient, access_token: str, platform: Platform
):
    xbox = make_platform("xbox", name="Xbox")
    port = {"id": 30, "name": "Bloody Roar Extreme", "type": "port"}
    fury = make_rom(
        platform,
        "Bloody Roar: Primal Fury",
        igdb_id=3,
        igdb_metadata=series("BR", Y2002, ports=[port]),
    )
    # IGDB left the port out of the collection; the link still finds it.
    extreme = make_rom(
        xbox,
        "Bloody Roar Extreme",
        igdb_id=30,
        igdb_metadata={"first_release_date": Y2002 + 86400 * 300},
    )

    games = level_select(client, access_token, fury.id)

    assert {g["rom_id"]: g["relation"] for g in games} == {
        fury.id: "this_game",
        extreme.id: "port",
    }


def test_the_other_side_of_an_igdb_link_is_the_original(
    client: TestClient, access_token: str, platform: Platform
):
    remaster = {"id": 40, "name": "Bloody Roar HD", "type": "remaster"}
    first = make_rom(
        platform,
        "Bloody Roar",
        igdb_id=1,
        igdb_metadata=series("BR", Y1997, remasters=[remaster]),
    )
    hd = make_rom(
        platform, "Bloody Roar HD", igdb_id=40, igdb_metadata=series("BR", Y2002)
    )

    from_hd = level_select(client, access_token, hd.id)
    from_first = level_select(client, access_token, first.id)

    assert [(g["rom_id"], g["relation"]) for g in from_hd] == [
        (first.id, "original"),
        (hd.id, "this_game"),
    ]
    assert [(g["rom_id"], g["relation"]) for g in from_first] == [
        (first.id, "this_game"),
        (hd.id, "remaster"),
    ]


def test_numbered_sequels_link_by_title_without_series_data(
    client: TestClient, access_token: str, platform: Platform
):
    first = make_rom(
        platform,
        "Jet Moto",
        igdb_id=50,
        igdb_metadata={"first_release_date": Y1997},
    )
    # Never matched to IGDB, so no series: the title still links it.
    second = make_rom(platform, "Jet Moto 2: Championship Edition")
    third = make_rom(platform, "Jet Moto III")
    # Same words without a sequel number, or a version number, stay out.
    make_rom(platform, "Jet Moto Racing Pack")
    make_rom(platform, "Jet Moto 2.0")

    games = level_select(client, access_token, first.id)

    assert [g["rom_id"] for g in games][0] == first.id
    assert {g["rom_id"]: g["relation"] for g in games} == {
        first.id: "this_game",
        second.id: "sequel",
        third.id: "sequel",
    }


def test_the_closest_series_wins_and_budget_labels_are_ignored(
    client: TestClient, access_token: str, platform: Platform
):
    def sonic(name: str, *collections: str) -> Any:
        return make_rom(
            platform, name, igdb_metadata={"collections": list(collections)}
        )

    adventure = sonic("Sonic Adventure", "Sonic Adventure", "Sonic the Hedgehog")
    adventure_two = sonic(
        "Sonic Adventure Two", "Sonic Adventure", "Sonic the Hedgehog"
    )
    sonic("Sonic Spinball", "Sonic the Hedgehog")
    # A budget line groups unrelated games; it is never a series.
    cheap = sonic("Cheap Racer", "SuperLite 1500")
    other_cheap = sonic("Cheap Puzzler", "SuperLite 1500")

    from_adventure = level_select(client, access_token, adventure.id)
    from_cheap = level_select(client, access_token, cheap.id)

    assert {g["rom_id"] for g in from_adventure} == {adventure.id, adventure_two.id}
    assert other_cheap.id not in {g["rom_id"] for g in from_cheap}
    assert from_cheap == []
