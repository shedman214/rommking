"""Exact duplicate ROMs: the same file imported twice on one platform.

Versions of one game (regions, revisions) already share a card through the
sibling groups; this module is only about byte-identical copies, matched by
file hash, and about moving a copy's user data onto the one being kept so
removing the copy never loses saves, states, notes or play history.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, cast

from sqlalchemy import or_, select, text
from sqlalchemy.orm import Session

from decorators.database import INJECTED_SESSION, begin_session
from handler.auth.rom_visibility import RomVisibilityFilter
from models.rom import Rom


@dataclass(frozen=True)
class DuplicateMatch:
    rom_id: int
    fs_name: str
    match: str  # "sha1", "md5" or "crc+size"


@dataclass
class MoveResult:
    saves: int = 0
    states: int = 0
    screenshots: int = 0
    snapshots: int = 0
    notes: int = 0
    play_sessions: int = 0
    user_props: int = 0
    collections: int = 0


def _match_kind(a: Any, b: Any) -> str | None:
    """How two rows (sha1, md5, crc, size) match, or None."""
    sha1_a, md5_a, crc_a, size_a = a
    sha1_b, md5_b, crc_b, size_b = b
    if sha1_a and sha1_b:
        return "sha1" if sha1_a == sha1_b else None
    if md5_a and md5_b:
        return "md5" if md5_a == md5_b else None
    if crc_a and crc_b and size_a and size_b and crc_a == crc_b and size_a == size_b:
        return "crc+size"
    return None


class DBDuplicatesHandler:
    @begin_session
    def exact_duplicates(
        self,
        rom_id: int,
        visibility: RomVisibilityFilter,
        session: Session = INJECTED_SESSION,
    ) -> list[DuplicateMatch]:
        row = session.execute(
            select(
                Rom.platform_id,
                Rom.sha1_hash,
                Rom.md5_hash,
                Rom.crc_hash,
                Rom.fs_size_bytes,
            ).where(Rom.id == rom_id, *visibility.clauses())
        ).first()
        if row is None:
            return []
        platform_id, sha1, md5, crc, size = row
        hashes = (sha1, md5, crc, size)
        if not any(hashes[:3]):
            return []
        matching_hashes = []
        if sha1:
            matching_hashes.append(Rom.sha1_hash == sha1)
        if md5:
            matching_hashes.append(Rom.md5_hash == md5)
        if crc:
            matching_hashes.append(Rom.crc_hash == crc)
        candidates = session.execute(
            select(
                Rom.id,
                Rom.fs_name,
                Rom.sha1_hash,
                Rom.md5_hash,
                Rom.crc_hash,
                Rom.fs_size_bytes,
            ).where(
                Rom.platform_id == platform_id,
                Rom.id != rom_id,
                Rom.missing_from_fs.is_(False),
                or_(*matching_hashes),
                *visibility.clauses(),
            )
        ).all()
        found = []
        for cid, fs_name, *other in candidates:
            kind = _match_kind(hashes, tuple(other))
            if kind:
                found.append(DuplicateMatch(cid, fs_name, kind))
        return found

    @begin_session
    def duplicate_groups(
        self, visibility: RomVisibilityFilter, session: Session = INJECTED_SESSION
    ) -> list[list[int]]:
        """Every set of visible exact copies (same platform and SHA-1)."""
        rows = session.execute(
            select(Rom.platform_id, Rom.sha1_hash, Rom.id)
            .where(
                Rom.sha1_hash.is_not(None),
                Rom.sha1_hash != "",
                Rom.missing_from_fs.is_(False),
                *visibility.clauses(),
            )
            .order_by(Rom.platform_id, Rom.sha1_hash, Rom.id)
        ).all()
        groups: dict[tuple[int, str], list[int]] = {}
        for platform_id, sha1, rid in rows:
            if sha1:
                groups.setdefault((platform_id, sha1), []).append(rid)
        return [ids for ids in groups.values() if len(ids) > 1]

    @begin_session
    def move_user_data(
        self, src: int, dst: int, session: Session = INJECTED_SESSION
    ) -> MoveResult:
        """Move everything users made on `src` onto `dst` (both stay in place)."""
        res = MoveResult()
        p = {"src": src, "dst": dst}

        def update(table: str) -> int:
            result = session.execute(
                text(f"UPDATE {table} SET rom_id = :dst WHERE rom_id = :src"), p
            )
            return int(cast(Any, result).rowcount or 0)

        res.saves = update("saves")
        res.states = update("states")
        res.screenshots = update("screenshots")
        res.snapshots = update("snapshots")

        # Play sessions: unique per (user, device, rom, start); a clash means
        # the same session was recorded on both copies, so the copy's goes.
        for sid, user_id, device_id, start in session.execute(
            text(
                "SELECT id, user_id, device_id, start_time FROM play_sessions "
                "WHERE rom_id = :src"
            ),
            p,
        ).all():
            clash = session.execute(
                text(
                    "SELECT 1 FROM play_sessions WHERE rom_id = :dst AND user_id = :u "
                    "AND start_time = :t AND "
                    "((device_id IS NULL AND :d IS NULL) OR device_id = :d)"
                ),
                {"dst": dst, "u": user_id, "t": start, "d": device_id},
            ).first()
            if not clash:
                session.execute(
                    text("UPDATE play_sessions SET rom_id = :dst WHERE id = :id"),
                    {"dst": dst, "id": sid},
                )
                res.play_sessions += 1

        # Notes: unique per (rom, user, title); a clashing title gets a suffix.
        for nid, user_id, title in session.execute(
            text("SELECT id, user_id, title FROM rom_notes WHERE rom_id = :src"), p
        ).all():
            new_title = title
            n = 1
            while session.execute(
                text(
                    "SELECT 1 FROM rom_notes WHERE rom_id = :dst AND user_id = :u "
                    "AND title = :t"
                ),
                {"dst": dst, "u": user_id, "t": new_title},
            ).first():
                n += 1
                new_title = f"{title} ({n})"
            session.execute(
                text("UPDATE rom_notes SET rom_id = :dst, title = :t WHERE id = :id"),
                {"dst": dst, "t": new_title, "id": nid},
            )
            res.notes += 1

        # Per-user props (status, rating, last played...): one row per user.
        for rid, user_id in session.execute(
            text("SELECT id, user_id FROM rom_user WHERE rom_id = :src"), p
        ).all():
            has = session.execute(
                text("SELECT id FROM rom_user WHERE rom_id = :dst AND user_id = :u"),
                {"dst": dst, "u": user_id},
            ).first()
            if has:
                # Keep the kept copy's row; only carry the later last-played.
                session.execute(
                    text(
                        "UPDATE rom_user SET last_played = (SELECT last_played FROM "
                        "(SELECT last_played FROM rom_user WHERE id = :rid) s) "
                        "WHERE id = :keep AND (last_played IS NULL OR last_played < "
                        "(SELECT last_played FROM (SELECT last_played FROM rom_user "
                        "WHERE id = :rid) s2))"
                    ),
                    {"rid": rid, "keep": has[0]},
                )
            else:
                session.execute(
                    text("UPDATE rom_user SET rom_id = :dst WHERE id = :id"),
                    {"dst": dst, "id": rid},
                )
                res.user_props += 1

        # Collections: add the kept copy wherever the duplicate was.
        for (cid,) in session.execute(
            text("SELECT collection_id FROM collections_roms WHERE rom_id = :src"), p
        ).all():
            exists = session.execute(
                text(
                    "SELECT 1 FROM collections_roms WHERE collection_id = :c "
                    "AND rom_id = :dst"
                ),
                {"c": cid, "dst": dst},
            ).first()
            if not exists:
                session.execute(
                    text(
                        "UPDATE collections_roms SET rom_id = :dst "
                        "WHERE collection_id = :c AND rom_id = :src"
                    ),
                    {"c": cid, "dst": dst, "src": src},
                )
                res.collections += 1
        return res
