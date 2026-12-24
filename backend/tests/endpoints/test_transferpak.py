"""rommking: Pokémon Stadium's Transfer Pak picker."""

from types import SimpleNamespace

from tests.auth_helpers import user_headers

from handler.database import db_rom_handler
from islands.streaming import transferpak
from models.rom import Rom
from models.user import User


def _rom(name, slug):
    return SimpleNamespace(name=name, platform_slug=slug)


def test_which_games_take_a_transfer_pak():
    assert transferpak.stadium_generation(_rom("Pokémon Stadium", "n64")) == 1
    assert transferpak.stadium_generation(_rom("Pokémon Stadium 2", "n64")) == 2
    assert transferpak.stadium_generation(_rom("Pokémon Snap", "n64")) is None
    assert transferpak.stadium_generation(_rom("Pokémon Stadium", "gb")) is None


def test_which_cartridges_fit():
    assert transferpak.cartridge_kind(_rom("Pokémon Yellow Version", "gb")) == "yellow"
    assert (
        transferpak.cartridge_kind(_rom("Pokémon Crystal Version", "gbc")) == "crystal"
    )
    assert transferpak.cartridge_kind(_rom("Pokémon Pinball", "gbc")) is None
    assert transferpak.compatible(1, "red") and transferpak.compatible(2, "red")
    assert transferpak.compatible(2, "gold") and not transferpak.compatible(1, "gold")


def test_other_games_have_no_transfer_pak(client, admin_user: User, rom: Rom):
    body = client.get(
        f"/api/rommking/roms/{rom.id}/transferpak", headers=user_headers(admin_user)
    ).json()
    assert body["available"] is False
    resp = client.put(
        f"/api/rommking/roms/{rom.id}/transferpak",
        headers=user_headers(admin_user),
        json={"save_id": None},
    )
    assert resp.status_code == 400


def test_stadium_offers_the_picker_and_refuses_foreign_saves(
    client, admin_user: User, rom: Rom, monkeypatch
):
    db_rom_handler.update_rom(rom.id, {"name": "Pokémon Stadium"})
    monkeypatch.setattr("islands.streaming.transferpak.stadium_generation", lambda r: 1)
    url = f"/api/rommking/roms/{rom.id}/transferpak"
    body = client.get(url, headers=user_headers(admin_user)).json()
    assert body["available"] is True and body["generation"] == 1
    resp = client.put(url, headers=user_headers(admin_user), json={"save_id": 999999})
    assert resp.status_code == 400
    ok = client.put(url, headers=user_headers(admin_user), json={"save_id": None})
    assert ok.status_code == 200


def test_links_are_empty_for_other_games(client, admin_user: User, rom: Rom):
    resp = client.get(
        f"/api/rommking/roms/{rom.id}/transferpak/links",
        headers=user_headers(admin_user),
    )
    assert resp.status_code == 200
    assert resp.json() == []
