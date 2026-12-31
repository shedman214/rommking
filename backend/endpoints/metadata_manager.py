"""rommking: Metadata Manager phase 2 — history and undo, suggestions, backup.

* History lists recent changes to games' own metadata (see
  `handler.metadata_history`) and undoes one when the game still has the
  values that change left.
* Suggestions fill a game's missing genres, franchises, companies or game
  modes from the same game on another platform, or from other games in its
  series. Nothing is saved until an administrator applies a suggestion.
* Backup exports every game's own metadata as JSON and imports such a file
  back, matched by platform folder and file name, with a preview first.

Administrators only. Applying anything goes through the same save as the
game editor, so it lands in the history and can be undone.
"""

import math
import re
from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from datetime import datetime, timezone
from typing import Any, Final

from fastapi import HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from pydantic import ValidationError as PydanticValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from decorators.auth import protected_route
from decorators.database import INJECTED_SESSION, begin_session
from endpoints.roms import MANUAL_METADATA_ADAPTER, _save_manual_metadata
from handler.auth.constants import Scope
from handler.auth.dependencies import (
    assert_admin,
    get_rom_visibility_filter,
    visible_rom_or_404,
)
from handler.auth.rom_visibility import RomVisibilityFilter
from handler.database import db_rom_handler
from handler.metadata_history import manual_diff
from models.audit_event import AuditAction, AuditEvent
from models.platform import Platform
from models.rom import MEDIA_OVERRIDES_KEY, Rom
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/metadata-manager", tags=["metadata manager"])

HISTORY_MAX: Final = 200
SUGGESTIONS_MAX: Final = 60
SUGGESTED_VALUES_MAX: Final = 8
APPLY_MAX: Final = 200
IMPORT_GAMES_MAX: Final = 50_000
PREVIEW_MAX: Final = 60
EXPORT_FORMAT: Final = "romking-metadata"
EXPORT_VERSION: Final = 1

# Fields a suggestion can fill. Age ratings only come from the same game:
# games in a series are often rated differently.
SUGGESTION_FIELDS: Final = (
    "genres",
    "franchises",
    "developers",
    "publishers",
    "game_modes",
    "age_ratings",
)
_SAME_GAME_ONLY: Final = frozenset({"age_ratings"})

_BRACKETS = re.compile(r"\([^)]*\)|\[[^\]]*\]")
_NOT_WORD = re.compile(r"[^a-z0-9]+")
_SUBTITLE = re.compile(r"\s*(?::|\s-\s)\s*")
_SEQUEL_WORDS: Final = frozenset(
    {"ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "part", "episode"}
)


def _admin(request: Request) -> None:
    assert_admin(request)


# --- History ---------------------------------------------------------------


def _history_row(event: AuditEvent, undone: set[int]) -> dict[str, Any]:
    data = event.data or {}
    truncated = bool(data.get("truncated")) or not isinstance(data.get("before"), dict)
    return {
        "id": event.id,
        "occurred_at": event.occurred_at.isoformat() if event.occurred_at else None,
        "actor_name": event.actor_name,
        "rom_id": int(event.target_id) if (event.target_id or "").isdigit() else None,
        "rom_name": event.target_name,
        "fields": list(data.get("fields") or []),
        "before": data.get("before") if not truncated else None,
        "after": data.get("after") if not truncated else None,
        "source": data.get("source") or "edit",
        "undo_of": data.get("undo_of"),
        "truncated": truncated,
        "undone": event.id in undone,
    }


@begin_session
def _history_events(
    limit: int, rom_id: int | None, session: Session = INJECTED_SESSION
) -> list[AuditEvent]:
    query = select(AuditEvent).where(AuditEvent.action == AuditAction.ROM_METADATA)
    if rom_id is not None:
        query = query.where(AuditEvent.target_id == str(rom_id))
    query = query.order_by(AuditEvent.occurred_at.desc(), AuditEvent.id.desc())
    return list(session.scalars(query.limit(limit)).all())


@begin_session
def _event(event_id: int, session: Session = INJECTED_SESSION) -> AuditEvent | None:
    return session.get(AuditEvent, event_id)


def _undone_ids(events: Iterable[AuditEvent]) -> set[int]:
    return {
        int(e.data["undo_of"])
        for e in events
        if isinstance((e.data or {}).get("undo_of"), int)
    }


@protected_route(router.get, "/history", [Scope.ROMS_WRITE], responses=errors(403))
def metadata_history(
    request: Request,
    limit: int = Query(100, ge=1, le=HISTORY_MAX),
    rom_id: int | None = Query(None, ge=1),
) -> dict[str, Any]:
    """Recent changes to games' own metadata, newest first."""
    _admin(request)
    visibility = get_rom_visibility_filter(request)
    events = _history_events(limit, rom_id)
    undone = _undone_ids(events)
    visible = _visible_ids(visibility, [_target(e) for e in events])
    rows = [_history_row(e, undone) for e in events if _target(e) in visible]
    return {"items": rows}


def _target(event: AuditEvent) -> int | None:
    target = event.target_id or ""
    return int(target) if target.isdigit() else None


@begin_session
def _visible_ids(
    visibility: RomVisibilityFilter,
    ids: Iterable[int | None],
    session: Session = INJECTED_SESSION,
) -> set[int]:
    wanted = {i for i in ids if i is not None}
    if not wanted:
        return set()
    return set(
        session.scalars(
            select(Rom.id).where(Rom.id.in_(wanted), *visibility.clauses())
        ).all()
    )


@protected_route(
    router.post,
    "/history/{event_id}/undo",
    [Scope.ROMS_WRITE],
    responses=errors(403, 404, 409, 422),
)
def undo_metadata_change(request: Request, event_id: int) -> dict[str, Any]:
    """Put back what a recorded change replaced, if the game still has what it left."""
    _admin(request)
    event = _event(event_id)
    if event is None or event.action != AuditAction.ROM_METADATA:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such metadata change")
    rom_id = _target(event)
    rom = visible_rom_or_404(
        request, db_rom_handler.get_rom(rom_id) if rom_id else None, rom_id or 0
    )
    data = event.data or {}
    before, after = data.get("before"), data.get("after")
    if (
        data.get("truncated")
        or not isinstance(before, dict)
        or not isinstance(after, dict)
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This change was too large to keep and can't be undone",
        )
    later = _history_events(HISTORY_MAX, rom.id)
    if event.id in _undone_ids(later):
        raise HTTPException(status.HTTP_409_CONFLICT, "This change was already undone")
    current = dict(rom.manual_metadata or {})
    now, _ = manual_diff(current, None)
    moved = sorted(k for k in after if now.get(k) != after.get(k))
    if moved:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Changed again since: {', '.join(moved)}",
        )
    restored = dict(current)
    for key, value in before.items():
        if value is None:
            restored.pop(key, None)
        else:
            restored[key] = value
    manual = _validated(restored, current)
    _save_manual_metadata(request, rom, manual, source="undo", undo_of=event.id)
    return {"rom_id": rom.id, "fields": sorted(before)}


def _validated(manual: Mapping[str, Any], current: Mapping[str, Any]) -> dict[str, Any]:
    """Validated own metadata, keeping the game's media folder overrides."""
    plain = {k: v for k, v in manual.items() if k != MEDIA_OVERRIDES_KEY}
    try:
        valid: dict[str, Any] = dict(MANUAL_METADATA_ADAPTER.validate_python(plain))
    except PydanticValidationError as exc:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"Invalid metadata: {exc}"
        ) from exc
    if media := current.get(MEDIA_OVERRIDES_KEY):
        valid[MEDIA_OVERRIDES_KEY] = media
    return valid


# --- Suggestions -------------------------------------------------------------


def _title(name: str) -> str:
    return _NOT_WORD.sub(" ", _BRACKETS.sub(" ", name.lower())).strip()


def _series(name: str) -> str:
    """A title's series stem: no region tags, subtitle or sequel number."""
    head = _SUBTITLE.split(_BRACKETS.sub(" ", name.lower()), maxsplit=1)[0]
    words = _NOT_WORD.sub(" ", head).split()
    while words and (words[-1].isdigit() or words[-1] in _SEQUEL_WORDS):
        words.pop()
    stem = " ".join(words)
    return stem if len(stem) >= 4 else ""


def _values(rom: Rom, field: str) -> list[str]:
    raw = getattr(rom.metadatum, field, None) or []
    return [v.strip() for v in raw if isinstance(v, str) and v.strip()]


def _consensus(donors: list[list[str]]) -> list[str]:
    """Values most donors share, most common first."""
    counts = Counter(v for values in donors for v in dict.fromkeys(values))
    need = math.ceil(len(donors) / 2)
    return [v for v, n in counts.most_common() if n >= need][:SUGGESTED_VALUES_MAX]


@begin_session
def _visible_games(
    visibility: RomVisibilityFilter, session: Session = INJECTED_SESSION
) -> list[tuple[Rom, Platform]]:
    query = (
        select(Rom, Platform)
        .join(Platform, Platform.id == Rom.platform_id)
        .where(Rom.missing_from_fs.is_(False), *visibility.clauses())
        .order_by(Rom.name, Rom.id)
    )
    return [(r, p) for r, p in session.execute(query).all()]


def _suggest(
    games: list[tuple[Rom, Platform]], field: str
) -> tuple[int, list[dict[str, Any]]]:
    by_title: dict[str, list[tuple[Rom, Platform, list[str]]]] = defaultdict(list)
    by_series: dict[str, list[tuple[Rom, Platform, list[str]]]] = defaultdict(list)
    missing: list[tuple[Rom, Platform]] = []
    for rom, platform in games:
        name = rom.name or rom.fs_name_no_ext
        values = _values(rom, field)
        if not values:
            missing.append((rom, platform))
            continue
        if title := _title(name):
            by_title[title].append((rom, platform, values))
        if series := _series(name):
            by_series[series].append((rom, platform, values))
    found: list[dict[str, Any]] = []
    for rom, platform in missing:
        name = rom.name or rom.fs_name_no_ext
        reason = "same-game"
        donors = by_title.get(_title(name), [])
        if not donors and field not in _SAME_GAME_ONLY:
            reason = "series"
            donors = by_series.get(_series(name), [])
        if not donors:
            continue
        values = _consensus([d[2] for d in donors])
        if not values:
            continue
        donor, donor_platform, _ = donors[0]
        found.append(
            {
                "id": rom.id,
                "name": name,
                "platform": platform.custom_name or platform.name,
                "field": field,
                "values": values,
                "reason": reason,
                "donor": donor.name or donor.fs_name_no_ext,
                "donor_platform": donor_platform.custom_name or donor_platform.name,
                "donors": len(donors),
            }
        )
    return len(found), found[:SUGGESTIONS_MAX]


@protected_route(
    router.get, "/suggestions", [Scope.ROMS_WRITE], responses=errors(400, 403, 422)
)
def metadata_suggestions(
    request: Request, field: str = Query("genres")
) -> dict[str, Any]:
    """Values for games missing `field`, from the same game elsewhere or its series."""
    _admin(request)
    if field not in SUGGESTION_FIELDS:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Unknown field {field}")
    games = _visible_games(get_rom_visibility_filter(request))
    count, items = _suggest(games, field)
    return {"field": field, "count": count, "items": items}


class SuggestionApplyItem(BaseModel):
    rom_id: int = Field(ge=1)
    field: str
    values: list[str] = Field(min_length=1, max_length=20)


class SuggestionApplyBody(BaseModel):
    items: list[SuggestionApplyItem] = Field(min_length=1, max_length=APPLY_MAX)


@protected_route(
    router.post,
    "/suggestions/apply",
    [Scope.ROMS_WRITE],
    responses=errors(400, 403, 422),
)
def apply_metadata_suggestions(
    request: Request, body: SuggestionApplyBody
) -> dict[str, Any]:
    """Save suggested values to games that are still missing them."""
    _admin(request)
    visible = _visible_ids(
        get_rom_visibility_filter(request), [i.rom_id for i in body.items]
    )
    saved = skipped = 0
    for item in body.items:
        values = [v.strip()[:200] for v in item.values if v.strip()]
        rom = db_rom_handler.get_rom(item.rom_id) if item.rom_id in visible else None
        if (
            item.field not in SUGGESTION_FIELDS
            or not values
            or rom is None
            or _values(rom, item.field)
        ):
            skipped += 1
            continue
        current = dict(rom.manual_metadata or {})
        manual = _validated({**current, item.field: values}, current)
        _save_manual_metadata(request, rom, manual, source="suggestion")
        saved += 1
    return {"saved": saved, "skipped": skipped}


# --- Backup ------------------------------------------------------------------


def _own(manual: Mapping[str, Any] | None) -> dict[str, Any]:
    _, own = manual_diff(None, manual)
    return {k: v for k, v in own.items() if v is not None}


@protected_route(router.get, "/export", [Scope.ROMS_WRITE], responses=errors(403))
def export_metadata(request: Request) -> dict[str, Any]:
    """Every visible game's own metadata, to keep or bring to another server."""
    _admin(request)
    games = [
        {
            "id": rom.id,
            "platform_slug": platform.fs_slug,
            "fs_name": rom.fs_name,
            "name": rom.name or rom.fs_name_no_ext,
            "manual_metadata": own,
        }
        for rom, platform in _visible_games(get_rom_visibility_filter(request))
        if (own := _own(rom.manual_metadata))
    ]
    return {
        "format": EXPORT_FORMAT,
        "version": EXPORT_VERSION,
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "games": games,
    }


class ImportGame(BaseModel):
    platform_slug: str = Field(max_length=100)
    fs_name: str = Field(max_length=1000)
    id: int | None = None
    name: str | None = Field(None, max_length=1000)
    manual_metadata: dict[str, Any]


class ImportBody(BaseModel):
    format: str
    version: int
    games: list[ImportGame] = Field(max_length=IMPORT_GAMES_MAX)


@protected_route(
    router.post, "/import", [Scope.ROMS_WRITE], responses=errors(400, 403, 422)
)
def import_metadata(
    request: Request,
    body: ImportBody,
    apply: bool = Query(False, description="Save the changes; otherwise only preview."),
) -> dict[str, Any]:
    """Preview, then apply, a metadata backup. Games match by platform folder and file name."""
    _admin(request)
    if body.format != EXPORT_FORMAT or body.version != EXPORT_VERSION:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "This isn't a RomKing metadata backup"
        )
    games = _visible_games(get_rom_visibility_filter(request))
    by_file = {(p.fs_slug, r.fs_name): (r, p) for r, p in games}
    by_id = {r.id: (r, p) for r, p in games}
    changed: list[tuple[Rom, Platform, dict[str, Any], list[str]]] = []
    unchanged = invalid = 0
    unmatched: list[str] = []
    for game in body.games:
        hit = by_file.get((game.platform_slug, game.fs_name))
        if (
            hit is None
            and game.id in by_id
            and by_id[game.id][0].fs_name == game.fs_name
        ):
            hit = by_id[game.id]
        if hit is None:
            unmatched.append(game.name or game.fs_name)
            continue
        rom, platform = hit
        try:
            wanted = _own(
                MANUAL_METADATA_ADAPTER.validate_python(
                    {
                        k: v
                        for k, v in game.manual_metadata.items()
                        if k != MEDIA_OVERRIDES_KEY
                    }
                )
            )
        except PydanticValidationError:
            invalid += 1
            continue
        old, _ = manual_diff(rom.manual_metadata, wanted)
        if not old:
            unchanged += 1
            continue
        changed.append((rom, platform, wanted, sorted(old)))
    applied = 0
    if apply:
        for rom, _, wanted, _ in changed:
            fresh = db_rom_handler.get_rom(rom.id)
            if fresh is None:
                continue
            current = dict(fresh.manual_metadata or {})
            _save_manual_metadata(
                request, fresh, _validated(wanted, current), source="import"
            )
            applied += 1
    return {
        "games": len(body.games),
        "matched": len(changed) + unchanged + invalid,
        "changed": len(changed),
        "unchanged": unchanged,
        "unmatched": len(unmatched),
        "invalid": invalid,
        "applied": applied,
        "items": [
            {
                "id": rom.id,
                "name": rom.name or rom.fs_name_no_ext,
                "platform": platform.custom_name or platform.name,
                "fields": fields,
            }
            for rom, platform, _, fields in changed[:PREVIEW_MAX]
        ],
        "unmatched_names": unmatched[:20],
    }
