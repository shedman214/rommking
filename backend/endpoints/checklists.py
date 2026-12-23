"""Checklists: curated game lists compared against the library ("Missing from my library")."""

from dataclasses import asdict
from typing import Any

from fastapi import HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from decorators.auth import protected_route
from decorators.database import INJECTED_SESSION, begin_session
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter
from handler.checklists import compare, parse_lines
from models.checklist import Checklist, ChecklistItem
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/checklists", tags=["checklists"])


class ChecklistIn(BaseModel):
    name: str = Field(min_length=1, max_length=400)
    description: str = ""
    text: str | None = None
    """One game per line: `Title | Platform | IGDB id` (platform and id optional)."""
    default_platform: str = ""
    """Platform for lines that don't name one."""


class ChecklistOut(BaseModel):
    id: int
    name: str
    description: str
    item_count: int
    text: str


def _text(items: list[ChecklistItem]) -> str:
    lines = []
    for i in items:
        parts = [i.title]
        if i.platform or i.igdb_id:
            parts.append(i.platform)
        if i.igdb_id:
            parts.append(str(i.igdb_id))
        lines.append(" | ".join(parts))
    return "\n".join(lines)


def _out(c: Checklist) -> ChecklistOut:
    return ChecklistOut(
        id=c.id,
        name=c.name,
        description=c.description or "",
        item_count=len(c.items),
        text=_text(c.items),
    )


def _set_items(c: Checklist, data: ChecklistIn) -> None:
    c.items.clear()
    for pos, (title, platform, igdb_id) in enumerate(
        parse_lines(data.text or "", data.default_platform)
    ):
        c.items.append(
            ChecklistItem(position=pos, title=title, platform=platform, igdb_id=igdb_id)
        )


# ---------------- database work (one transaction each) ----------------


@begin_session
def _list(user_id: int, session: Session = INJECTED_SESSION) -> list[ChecklistOut]:
    rows = session.scalars(
        select(Checklist).where(Checklist.user_id == user_id).order_by(Checklist.name)
    ).all()
    return [_out(c) for c in rows]


@begin_session
def _create(
    user_id: int, data: ChecklistIn, session: Session = INJECTED_SESSION
) -> ChecklistOut:
    c = Checklist(user_id=user_id, name=data.name, description=data.description)
    _set_items(c, data)
    session.add(c)
    session.flush()
    return _out(c)


def _get_own(session: Session, user_id: int, id: int) -> Checklist:
    c = session.get(Checklist, id)
    if c is None or c.user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Checklist not found")
    return c


@begin_session
def _update(
    user_id: int, id: int, data: ChecklistIn, session: Session = INJECTED_SESSION
) -> ChecklistOut:
    c = _get_own(session, user_id, id)
    c.name, c.description = data.name, data.description
    if data.text is not None:
        _set_items(c, data)
    session.flush()
    return _out(c)


@begin_session
def _delete(user_id: int, id: int, session: Session = INJECTED_SESSION) -> None:
    session.delete(_get_own(session, user_id, id))


@begin_session
def _compare(
    user_id: int, id: int, visibility: Any, session: Session = INJECTED_SESSION
) -> dict[str, Any]:
    c = _get_own(session, user_id, id)
    results = compare(
        session, visibility, [(i.id, i.title, i.platform, i.igdb_id) for i in c.items]
    )
    summary = {"owned": 0, "other_platform": 0, "missing": 0}
    for r in results:
        summary[r.status] += 1
    return {
        "checklist": _out(c).model_dump(),
        "summary": {**summary, "total": len(results)},
        "items": [asdict(r) for r in results],
    }


# ---------------- routes ----------------


@protected_route(router.get, "", [Scope.COLLECTIONS_READ])
def list_checklists(request: Request) -> list[ChecklistOut]:
    """Your checklists."""
    return _list(request.user.id)


@protected_route(router.post, "", [Scope.COLLECTIONS_WRITE], status_code=201)
def create_checklist(request: Request, data: ChecklistIn) -> ChecklistOut:
    """Create a checklist from pasted lines."""
    return _create(request.user.id, data)


@protected_route(router.put, "/{id}", [Scope.COLLECTIONS_WRITE], responses=errors(404))
def update_checklist(request: Request, id: int, data: ChecklistIn) -> ChecklistOut:
    """Rename a checklist; with `text`, replace its games."""
    return _update(request.user.id, id, data)


@protected_route(
    router.delete,
    "/{id}",
    [Scope.COLLECTIONS_WRITE],
    status_code=204,
    responses=errors(404),
)
def delete_checklist(request: Request, id: int) -> None:
    """Delete a checklist (never touches the library)."""
    _delete(request.user.id, id)


@protected_route(
    router.get,
    "/{id}/compare",
    [Scope.COLLECTIONS_READ, Scope.ROMS_READ],
    responses=errors(404),
)
def compare_checklist(request: Request, id: int) -> dict[str, Any]:
    """Each game's library status: owned, owned on another platform, or missing."""
    return _compare(request.user.id, id, get_rom_visibility_filter(request))


# ---------------- ready-made catalogue (rommking) ----------------
# "Top N <platform>" lists from IGDB's ratings, for the platforms in this
# library. Imported as an ordinary checklist (title | platform | IGDB id), so
# matching is by IGDB id first, then title.

CATALOGUE_SIZES = (25, 50, 100)
MIN_RATINGS = 50


class CatalogueEntry(BaseModel):
    platform_id: int
    platform: str
    sizes: list[int]


@begin_session
def _catalogue(session: Session = INJECTED_SESSION) -> list[CatalogueEntry]:
    from models.platform import Platform
    from models.rom import Rom

    has_games = select(Rom.id).where(Rom.platform_id == Platform.id).exists()
    rows = session.scalars(
        select(Platform)
        .where(Platform.igdb_id.is_not(None), has_games)
        .order_by(Platform.name)
    ).all()
    return [
        CatalogueEntry(
            platform_id=p.id,
            platform=p.custom_name or p.name,
            sizes=list(CATALOGUE_SIZES),
        )
        for p in rows
    ]


@protected_route(router.get, "/catalogue", [Scope.COLLECTIONS_READ])
def checklist_catalogue(request: Request) -> list[CatalogueEntry]:
    """Ready-made lists you can add: the top-rated games (IGDB) per platform in your library."""
    return _catalogue()


class CatalogueImport(BaseModel):
    size: int = Field(default=50)


@protected_route(
    router.post,
    "/catalogue/{platform_id}",
    [Scope.COLLECTIONS_WRITE],
    status_code=201,
    responses=errors(400, 404),
)
async def import_catalogue(
    request: Request, platform_id: int, data: CatalogueImport
) -> ChecklistOut:
    """Create a checklist of the top-rated games on IGDB for one platform."""
    from handler.database import db_platform_handler
    from handler.metadata import meta_igdb_handler

    if data.size not in CATALOGUE_SIZES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose 25, 50 or 100 games")
    platform = db_platform_handler.get_platform(platform_id)
    if platform is None or not platform.igdb_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Platform not found on IGDB")
    games: list[Any] = []
    # Popular platforms: require a real number of ratings; fall back for small ones.
    for min_count in (MIN_RATINGS, 10):
        games = await meta_igdb_handler.igdb_service.list_games(
            fields=["name", "total_rating", "total_rating_count"],
            where=(
                f"platforms = ({int(platform.igdb_id)}) & total_rating_count >= {min_count}"
                " & version_parent = null; sort total_rating desc"
            ),
            limit=data.size,
        )
        if len(games) >= min(data.size, 20):
            break
    if not games:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "IGDB has no rated games for this platform"
        )
    name = platform.custom_name or platform.name
    lines = [
        f"{str(g['name']).replace('|', '/')} | {name} | {int(g['id'])}"
        for g in games
        if g.get("name") and g.get("id")
    ]
    return _create(
        request.user.id,
        ChecklistIn(
            name=f"Top {len(lines)} {name} (IGDB)",
            description=f"The {len(lines)} highest-rated {name} games on IGDB.",
            text="\n".join(lines),
        ),
    )
