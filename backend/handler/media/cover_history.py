"""rommking: the covers an edit replaced, kept so Artwork Studio can restore them.

Before an edit uploads, links or removes a cover, the large cover on disk is
copied to `<rom resources>/cover-history/<UTC time>.<ext>`. Only the newest
`KEEP` copies stay, and a cover identical to the newest copy is not kept
twice. Scans never add copies: they only replace provider art the user did
not choose. The folder sits beside `cover/`, which removing a cover deletes.
"""

from __future__ import annotations

import hashlib
import re
import shutil
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from config import FRONTEND_RESOURCES_PATH
from handler.filesystem import fs_resource_handler
from handler.filesystem.base_handler import CoverSize
from models.rom import Rom

HISTORY_DIR = "cover-history"
KEEP = 5
NAME_RE = re.compile(r"^\d{8}T\d{12}\.(?:png|jpe?g|webp|gif|avif)$")


@dataclass(frozen=True)
class HistoryEntry:
    name: str
    path: Path
    saved_at: datetime

    @property
    def url(self) -> str:
        relative = self.path.relative_to(fs_resource_handler.base_path)
        return f"{FRONTEND_RESOURCES_PATH}/{relative.as_posix()}"


def _folder(rom: Rom) -> Path:
    return fs_resource_handler.validate_path(f"{rom.fs_resources_path}/{HISTORY_DIR}")


def _current_cover(rom: Rom) -> Path | None:
    cover_dir = fs_resource_handler.validate_path(f"{rom.fs_resources_path}/cover")
    if not cover_dir.is_dir():
        return None
    found = sorted(cover_dir.glob(f"{CoverSize.BIG.value}.*"))
    # The .webp sibling is a copy made for browsers; the original is kept.
    originals = [p for p in found if p.suffix != ".webp"] or found
    return originals[0] if originals else None


def entries(rom: Rom) -> list[HistoryEntry]:
    """The kept covers, newest first."""
    folder = _folder(rom)
    if not folder.is_dir():
        return []
    kept = []
    for path in folder.iterdir():
        if not path.is_file() or not NAME_RE.match(path.name):
            continue
        stamp = datetime.strptime(path.name[:21], "%Y%m%dT%H%M%S%f").replace(
            tzinfo=UTC
        )
        kept.append(HistoryEntry(name=path.name, path=path, saved_at=stamp))
    kept.sort(key=lambda entry: entry.name, reverse=True)
    return kept


def find(rom: Rom, name: str) -> HistoryEntry | None:
    if not NAME_RE.match(name):
        return None
    return next((entry for entry in entries(rom) if entry.name == name), None)


def _digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def snapshot(rom: Rom) -> HistoryEntry | None:
    """Keep the rom's current large cover, if it has one; returns the new copy."""
    current = _current_cover(rom)
    if current is None:
        return None
    kept = entries(rom)
    if kept and _digest(kept[0].path) == _digest(current):
        return None
    folder = _folder(rom)
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%f")
    target = folder / f"{stamp}{current.suffix.lower()}"
    shutil.copyfile(current, target)
    for old in entries(rom)[KEEP:]:
        old.path.unlink(missing_ok=True)
    return find(rom, target.name)
