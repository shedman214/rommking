"""rommking: N64 launches for RetroArch's Mupen64Plus-Next: a local copy of the
game (the core hangs reading it off the library share) and the Transfer Pak
(Pokémon Stadium 1/2).

RomM sends `transferpak` = {"gb_rom": <library path of the Game Boy ROM>,
"save": <base64 .sav>, "game": <name>} with activate. Mupen64Plus-Next reads the
Transfer Pak cartridge from files beside the N64 ROM: "<rom name>.gb" and
"<rom name>.sav", with core option mupen64plus-pak1 = "transfer". The N64 ROM is
copied into a private staging folder so the library is never touched. Every
other N64 launch is put back on the memory pak.
"""

import base64
import logging
import shutil
from pathlib import Path
from typing import Any, Optional

log = logging.getLogger(__name__)
STAGE = Path("/tmp/rommking-transferpak")
# Copies of N64 games kept on the slot's own disk. Reading a 32-64 MB game off
# the library share took minutes while the array was busy, every launch.
CACHE = Path("/config/rommking-n64-cache")
CACHE_KEEP = 12
PAK_KEY = "mupen64plus-pak1"
_pending: Optional[dict[str, Any]] = None
state: dict[str, Any] = {"active": False, "game": None}


def set_pending(raw: Any) -> None:
    global _pending
    _pending = raw if isinstance(raw, dict) and raw.get("gb_rom") and raw.get("save") else None


def _set_pak(value: str) -> None:
    from .emulators import retroarch as ra

    cfg = ra.CORE_OPTIONS_CFG
    lines = cfg.read_text().splitlines() if cfg.exists() else []
    lines = [line for line in lines if not line.startswith(PAK_KEY + " ")]
    lines.append(f'{PAK_KEY} = "{value}"')
    cfg.write_text("\n".join(lines) + "\n")


def _cached(rom_path: Path) -> Path:
    """A local copy of `rom_path`, copied again only when the library file changed."""
    CACHE.mkdir(parents=True, exist_ok=True)
    src = rom_path.stat()
    copy = CACHE / rom_path.name
    try:
        have = copy.stat()
        if have.st_size == src.st_size and int(have.st_mtime) == int(src.st_mtime):
            return copy
    except FileNotFoundError:
        pass
    partial = copy.with_name(copy.name + ".part")
    shutil.copyfile(rom_path, partial)
    shutil.copystat(rom_path, partial)
    partial.replace(copy)
    games = sorted(
        (f for f in CACHE.iterdir() if not f.name.endswith(".part")),
        key=lambda f: f.stat().st_atime,
        reverse=True,
    )
    for old in games[CACHE_KEEP:]:
        old.unlink(missing_ok=True)
    return copy


def _stage_game(rom_path: Path) -> Path:
    shutil.rmtree(STAGE, ignore_errors=True)
    STAGE.mkdir(parents=True)
    target = STAGE / rom_path.name
    shutil.copyfile(_cached(rom_path), target)
    return target


def stage(rom_path: Path, core: Path) -> Path:
    """The path RetroArch should boot: a staged copy with the cartridge beside it, or `rom_path`."""
    global _pending
    raw, _pending = _pending, None
    state.update(active=False, game=None)
    if "mupen64plus" not in Path(core).name:
        return rom_path
    if not raw:
        _set_pak("memory")
        # Mupen64Plus-Next hangs reading a game straight off the library share
        # (it stops at "Loading content"); a local copy boots normally.
        try:
            target = _stage_game(rom_path)
            log.info("n64: booting a local copy of %s", rom_path.name)
            return target
        except Exception as exc:
            log.error("n64: could not copy %s locally (%s); booting it in place", rom_path.name, exc)
            return rom_path
    try:
        gb = Path(raw["gb_rom"])
        save = base64.b64decode(raw["save"])
        target = _stage_game(rom_path)
        shutil.copyfile(gb, STAGE / (rom_path.name + ".gb"))
        (STAGE / (rom_path.name + ".sav")).write_bytes(save)
        _set_pak("transfer")
        state.update(active=True, game=raw.get("game"))
        log.info("transfer pak: %s plugged into %s", raw.get("game") or gb.name, rom_path.name)
        return target
    except Exception as exc:  # never block the launch over the extra
        log.error("transfer pak: could not stage the cartridge (%s); booting without it", exc)
        _set_pak("memory")
        return rom_path
