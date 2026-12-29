"""rommking: boot .rar games in RetroArch by unpacking them into a per-slot cache first.

RetroArch only opens .zip and .7z itself; a .rar reached the core as-is and the
core quit (Power Stone 2 and the other Dreamcast .rar dumps). The first launch
unpacks the archive once into RAR_CACHE_DIR; later launches reuse it. The cache
is capped and evicts the least recently played games.
"""

import logging
import os
from pathlib import Path
from typing import Optional

from .emulators import extraction_cache, rom_cache

log = logging.getLogger(__name__)

RAR_CACHE_DIR = Path(os.environ.get("RETROARCH_RAR_CACHE_DIR", "/config/.retroarch/rar"))
RAR_CACHE_MAX_GB = float(os.environ.get("RETROARCH_RAR_CACHE_MAX_GB", "12"))
RAR_EXTRACT_TIMEOUT = 1800.0

# Disc images first (the sheet or playlist, never a track), then cartridges.
_BOOT_EXTS = (
    ".m3u", ".gdi", ".chd", ".cue", ".cdi", ".ccd", ".iso", ".pbp", ".cso",
    ".nes", ".fds", ".sfc", ".smc", ".gba", ".gbc", ".gb", ".z64", ".n64", ".v64",
    ".md", ".gen", ".smd", ".bin", ".32x", ".sms", ".gg", ".pce", ".nds", ".a26",
    ".lnx", ".ws", ".wsc", ".ngp", ".ngc", ".vb", ".j64", ".col", ".int",
)


def boot_target(folder: Path) -> Optional[Path]:
    """The file to boot out of an unpacked archive, or None when nothing qualifies."""
    ranked = []
    try:
        for f in folder.rglob("*"):
            if f.name.startswith(".") or not f.is_file():
                continue
            ext = f.suffix.lower()
            if ext not in _BOOT_EXTS:
                continue
            rel = f.relative_to(folder)
            ranked.append((_BOOT_EXTS.index(ext), len(rel.parts), f.name.lower(), f))
    except OSError as exc:
        log.warning("rommking rar: could not read %s: %s", folder, exc)
        return None
    return min(ranked)[3] if ranked else None


CACHE = extraction_cache.ExtractionCache(
    name="retroarch rar",
    cache_dir=lambda: RAR_CACHE_DIR,
    enabled=lambda: True,
    max_gb=lambda: RAR_CACHE_MAX_GB,
    find_boot_target=boot_target,
    extract_timeout=lambda: RAR_EXTRACT_TIMEOUT,
    expansion_factor=lambda: 1.5,
    missing_target_error="held no file RetroArch can boot",
)


def boot_path(emulator, rom_path: Path) -> Path:
    """The file RetroArch should boot: the unpacked game for a .rar, else `rom_path` unchanged."""
    if rom_path.suffix.lower() != ".rar":
        return rom_path
    library = rom_cache.logical(rom_path)
    source = library if library != rom_path and library.is_file() else rom_path
    try:
        target = CACHE.extract(source, emulator)
    except (RuntimeError, OSError) as exc:
        log.warning("rommking rar: could not unpack %s: %s", rom_path.name, exc)
        return rom_path
    log.info("rommking rar: booting %s from %s", rom_path.name, target)
    return target
