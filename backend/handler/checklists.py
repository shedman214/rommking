"""Compare a checklist of games against the library.

Each checklist item is matched to the caller's visible ROMs by IGDB id when the
item has one, otherwise by a normalized title (case, accents, punctuation,
leading "The", bracketed tags and Roman numerals ignored). An item is "owned"
when a match is on the item's platform (or any platform when it names none),
"other_platform" when the only matches are on other platforms, else "missing".
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session

from handler.auth.rom_visibility import RomVisibilityFilter
from models.platform import Platform
from models.rom import Rom

_ROMAN = {
    "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7",
    "viii": "8", "ix": "9", "x": "10", "xi": "11", "xii": "12", "xiii": "13",
}
_BRACKETS = re.compile(r"[\(\[\{][^\)\]\}]*[\)\]\}]")


def normalize_title(title: str) -> str:
    s = unicodedata.normalize("NFKD", title or "").encode("ascii", "ignore").decode()
    s = _BRACKETS.sub(" ", s.lower())
    s = s.replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    s = re.sub(r"^the ", "", s)
    s = re.sub(r" the$", "", s)  # "Legend of Zelda, The"
    words = [_ROMAN.get(w, w) for w in s.split() if w != "the"]
    return " ".join(words)


def _norm_platform(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (s or "").lower())


@dataclass
class OwnedRom:
    id: int
    name: str
    platform_id: int
    platform_name: str


@dataclass
class ItemResult:
    id: int
    title: str
    platform: str
    platform_id: int | None
    platform_name: str | None
    igdb_id: int | None
    status: str  # owned | other_platform | missing
    matched_by: str | None  # igdb | title | None
    owned: list[OwnedRom] = field(default_factory=list)
    elsewhere: list[OwnedRom] = field(default_factory=list)


def parse_lines(text: str, default_platform: str = "") -> list[tuple[str, str, int | None]]:
    """`Title | Platform | IGDB id` per line (platform and id optional; tab works too)."""
    items: list[tuple[str, str, int | None]] = []
    for raw in (text or "").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in re.split(r"\s*[|\t]\s*", line)]
        title = parts[0]
        if not title:
            continue
        platform = parts[1] if len(parts) > 1 and parts[1] else default_platform
        igdb_id = None
        if len(parts) > 2 and parts[2].isdigit():
            igdb_id = int(parts[2])
        items.append((title[:400], platform[:100], igdb_id))
    return items


class _Library:
    def __init__(self, session: Session, visibility: RomVisibilityFilter):
        self.platforms: dict[int, Platform] = {
            p.id: p for p in session.scalars(select(Platform)).all()
        }
        q = visibility.restrict(
            select(
                Rom.id, Rom.platform_id, Rom.name, Rom.fs_name_no_tags, Rom.igdb_id
            ).where(Rom.missing_from_fs.is_(False)),
            Rom.id,
        )
        self.by_igdb: dict[int, list[OwnedRom]] = {}
        self.by_title: dict[str, list[OwnedRom]] = {}
        for rid, pid, name, fs_title, igdb in session.execute(q).all():
            p = self.platforms.get(pid)
            owned = OwnedRom(
                rid, name or fs_title, pid, (p.custom_name or p.name) if p else "?"
            )
            if igdb:
                self.by_igdb.setdefault(igdb, []).append(owned)
            for t in {normalize_title(name or ""), normalize_title(fs_title or "")}:
                if t:
                    self.by_title.setdefault(t, []).append(owned)
        self._platform_index: dict[str, int] = {}
        for p in self.platforms.values():
            for key in (p.slug, p.fs_slug, p.name, p.custom_name, p.igdb_slug):
                if key:
                    self._platform_index.setdefault(_norm_platform(key), p.id)

    def resolve_platform(self, text: str) -> int | None:
        key = _norm_platform(text)
        if not key:
            return None
        if key in self._platform_index:
            return self._platform_index[key]
        # "GameCube" -> "Nintendo GameCube": a unique name ending with it.
        hits = {
            pid for k, pid in self._platform_index.items() if k.endswith(key) and len(key) >= 3
        }
        return hits.pop() if len(hits) == 1 else None


def compare(
    session: Session,
    visibility: RomVisibilityFilter,
    items: list[tuple[int, str, str, int | None]],
) -> list[ItemResult]:
    lib = _Library(session, visibility)
    out: list[ItemResult] = []
    for item_id, title, platform_text, igdb_id in items:
        pid = lib.resolve_platform(platform_text)
        matches: list[OwnedRom] = []
        matched_by = None
        if igdb_id and igdb_id in lib.by_igdb:
            matches, matched_by = lib.by_igdb[igdb_id], "igdb"
        else:
            t = normalize_title(title)
            if t in lib.by_title:
                matches, matched_by = lib.by_title[t], "title"
        unique = {m.id: m for m in matches}.values()
        if pid is None:
            owned, elsewhere = list(unique), []
        else:
            owned = [m for m in unique if m.platform_id == pid]
            elsewhere = [m for m in unique if m.platform_id != pid]
        status = "owned" if owned else ("other_platform" if elsewhere else "missing")
        p = lib.platforms.get(pid) if pid else None
        out.append(
            ItemResult(
                id=item_id,
                title=title,
                platform=platform_text,
                platform_id=pid,
                platform_name=(p.custom_name or p.name) if p else None,
                igdb_id=igdb_id,
                status=status,
                matched_by=matched_by if (owned or elsewhere) else None,
                owned=owned,
                elsewhere=elsewhere,
            )
        )
    return out
