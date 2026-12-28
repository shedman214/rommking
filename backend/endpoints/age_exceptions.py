"""rommking: per-user age-limit exceptions (admin only).

A user with an age limit (Settings > Users > Edit) does not see games rated
above it. An admin can allow specific games anyway for that user, e.g.
Mortal Kombat for a kid's account limited to Teen. The list is stored on the
server and only admins can change it, so the user can't add to it.
"""

from fastapi import HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import delete, select

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import assert_admin
from handler.auth.permission_events import emit_permissions_changed
from handler.database import db_rom_handler, db_user_handler
from handler.database.base_handler import sync_session
from models.permission import AgeException
from utils.rommking_responses import errors
from utils.router import APIRouter
from utils.validation import BulkIds

router = APIRouter(prefix="/rommking", tags=["rommking"])


class AgeExceptionGame(BaseModel):
    rom_id: int
    name: str
    platform: str
    min_age: int | None


class AgeExceptionsUpdate(BaseModel):
    rom_ids: BulkIds = []


def _games(user_id: int) -> list[AgeExceptionGame]:
    with sync_session.begin() as session:
        ids = list(
            session.scalars(
                select(AgeException.rom_id).where(AgeException.user_id == user_id)
            ).all()
        )
    out: list[AgeExceptionGame] = []
    for rom in db_rom_handler.get_roms_by_ids(ids) if ids else []:
        out.append(
            AgeExceptionGame(
                rom_id=rom.id,
                name=rom.name or rom.fs_name,
                platform=rom.platform_display_name,
                min_age=rom.min_age,
            )
        )
    return sorted(out, key=lambda g: g.name.lower())


@protected_route(
    router.get,
    "/users/{user_id}/age-exceptions",
    [Scope.USERS_READ],
    responses=errors(403, 404),
)
def get_age_exceptions(request: Request, user_id: int) -> list[AgeExceptionGame]:
    """Games this user may play despite their age limit."""
    assert_admin(request)
    if db_user_handler.get_user(user_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return _games(user_id)


@protected_route(
    router.put,
    "/users/{user_id}/age-exceptions",
    [Scope.USERS_WRITE],
    responses=errors(403, 404),
)
async def set_age_exceptions(
    request: Request, user_id: int, body: AgeExceptionsUpdate
) -> list[AgeExceptionGame]:
    """Replace the games this user may play despite their age limit."""
    assert_admin(request)
    if db_user_handler.get_user(user_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    wanted = sorted(set(body.rom_ids))
    existing = (
        {r.id for r in db_rom_handler.get_roms_by_ids(wanted)} if wanted else set()
    )
    with sync_session.begin() as session:
        session.execute(delete(AgeException).where(AgeException.user_id == user_id))
        for rom_id in wanted:
            if rom_id in existing:
                session.add(AgeException(user_id=user_id, rom_id=rom_id))
    await emit_permissions_changed(user_id)
    return _games(user_id)
