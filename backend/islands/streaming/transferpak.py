"""rommking: the N64 Transfer Pak for Pokémon Stadium and Stadium 2.

The player picks one of their own Game Boy Pokémon saves in stream setup; the
choice is kept for a while per (user, game) and, when the stream starts, the
cartridge (the save's own Game Boy ROM) and the save go to the stream slot,
which plugs them into the Transfer Pak (Mupen64Plus-Next: the N64 ROM with
`.gb` and `.sav` beside it and `mupen64plus-pak1 = "transfer"`).

The save is read-only for now: whatever Stadium changes on the cartridge is not
written back to RomKing.
"""

import base64
import os
import re
from typing import Any

from config import ASSETS_BASE_PATH
from handler.database import db_rom_handler
from handler.database.base_handler import sync_session
from handler.redis_handler import sync_cache
from models.assets import Save
from models.rom import Rom, RomFile

CHOICE_TTL_SECONDS = 1800
_STADIUM = re.compile(r"pok[eé]mon stadium", re.IGNORECASE)
_HACK = re.compile(r"redux|8bitreloaded|hack", re.IGNORECASE)
GEN1 = ("red", "blue", "yellow")
GEN2 = ("gold", "silver", "crystal")


def stadium_generation(rom: Rom | None) -> int | None:
    """1 for Pokémon Stadium, 2 for Stadium 2, None for any other game."""
    if rom is None or rom.platform_slug != "n64" or not _STADIUM.search(rom.name or ""):
        return None
    return 2 if re.search(r"stadium\s*2", rom.name or "", re.IGNORECASE) else 1


def cartridge_kind(rom: Rom) -> str | None:
    """Which main-series Game Boy Pokémon game `rom` is ("red", "gold", ...)."""
    if rom.platform_slug not in ("gb", "gbc"):
        return None
    name = (rom.name or "").lower()
    if not re.search(r"pok[eé]mon", name):
        return None
    for kind in GEN1 + GEN2:
        if re.search(rf"\b{kind}\b", name):
            return kind
    return None


def compatible(generation: int, kind: str) -> bool:
    return kind in GEN1 or (generation == 2 and kind in GEN2)


def _cartridge_file(rom_id: int) -> RomFile | None:
    with sync_session.begin() as s:
        files = (
            s.query(RomFile)
            .filter(RomFile.rom_id == rom_id, RomFile.missing_from_fs.is_(False))
            .all()
        )
        for f in files:
            if f.file_name.lower().endswith((".gb", ".gbc")):
                s.expunge(f)
                return f
    return None


def eligible_saves(user_id: int, generation: int) -> list[dict[str, Any]]:
    """The user's own saves of Game Boy Pokémon games this Stadium can read, newest first."""
    out: list[dict[str, Any]] = []
    with sync_session.begin() as s:
        rows = (
            s.query(Save, Rom)
            .join(Rom, Rom.id == Save.rom_id)
            .filter(Save.user_id == user_id, Save.missing_from_fs.is_(False))
            .all()
        )
        for save, rom in rows:
            kind = cartridge_kind(rom)
            if not kind or not compatible(generation, kind):
                continue
            if not save.file_name.lower().endswith((".srm", ".sav")):
                continue
            out.append(
                {
                    "save_id": save.id,
                    "rom_id": rom.id,
                    "game": rom.name,
                    "file_name": save.file_name,
                    "updated_at": save.updated_at,
                }
            )
    out.sort(key=lambda x: x["updated_at"], reverse=True)
    return out


def _key(user_id: int, rom_id: int) -> str:
    return f"rommking:transferpak:{user_id}:{rom_id}"


def set_choice(user_id: int, rom_id: int, save_id: int | None) -> None:
    if save_id is None:
        sync_cache.delete(_key(user_id, rom_id))
    else:
        sync_cache.set(_key(user_id, rom_id), str(save_id), ex=CHOICE_TTL_SECONDS)


def get_choice(user_id: int, rom_id: int) -> int | None:
    raw = sync_cache.get(_key(user_id, rom_id))
    try:
        return int(raw) if raw is not None else None
    except TypeError, ValueError:
        return None


def payload_for(
    user_id: int, rom_id: int | None, library_path: str
) -> dict[str, Any] | None:
    """What the stream slot needs to plug the chosen cartridge in, or None."""
    if not rom_id:
        return None
    generation = stadium_generation(db_rom_handler.get_rom(rom_id))
    save_id = get_choice(user_id, rom_id)
    if generation is None or save_id is None:
        return None
    match = next(
        (s for s in eligible_saves(user_id, generation) if s["save_id"] == save_id),
        None,
    )
    if match is None:
        return None
    cart = _cartridge_file(match["rom_id"])
    with sync_session.begin() as s:
        save = s.get(Save, save_id)
        save_path = os.path.join(ASSETS_BASE_PATH, save.full_path) if save else None
    if cart is None or not save_path or not os.path.isfile(save_path):
        return None
    with open(save_path, "rb") as f:
        data = f.read()
    return {
        "gb_rom": f"{library_path}/{cart.full_path}",
        "save": base64.b64encode(data).decode("ascii"),
        "game": match["game"],
    }


def linked_games(rom: Rom) -> list[dict[str, Any]]:
    """The games on the other side of the Transfer Pak: Stadium for a Game Boy
    Pokémon game, the Game Boy games for Stadium. One entry per game, the USA
    one first, plain files over archives."""
    generation = stadium_generation(rom)
    kind = cartridge_kind(rom) if generation is None else None
    if generation is None and kind is None:
        return []
    with sync_session.begin() as s:
        rows = (
            s.query(Rom)
            .filter(Rom.missing_from_fs.is_(False), Rom.name.ilike("%pok%mon%"))
            .all()
        )
        candidates = []
        for other in rows:
            if generation is not None:
                ok = (k := cartridge_kind(other)) is not None and compatible(
                    generation, k
                )
            else:
                g = stadium_generation(other)
                ok = g is not None and compatible(g, kind or "")
            # Hacks (Redux and friends) may not be accepted by Stadium: originals only.
            if ok and not _HACK.search(f"{other.name} {other.fs_name}"):
                candidates.append(
                    (
                        other.id,
                        other.name or "",
                        other.fs_name or "",
                        other.platform_slug,
                    )
                )
    best: dict[str, tuple[int, str, str, str]] = {}
    for rid, name, fs, slug in candidates:
        score = (("(usa" in fs.lower()) * 2) + (
            not fs.lower().endswith((".zip", ".7z"))
        )
        current = best.get(name)
        if current is None or score > (
            ("(usa" in current[2].lower()) * 2
            + (not current[2].lower().endswith((".zip", ".7z")))
        ):
            best[name] = (rid, name, fs, slug)
    order = {k: i for i, k in enumerate(GEN1 + GEN2)}
    out: list[dict[str, Any]] = [
        {"rom_id": v[0], "name": v[1], "platform": v[3]} for v in best.values()
    ]
    out.sort(
        key=lambda g: (
            min(
                (order[k] for k in order if re.search(rf"\b{k}\b", g["name"].lower())),
                default=99,
            ),
            g["name"],
        )
    )
    return out
