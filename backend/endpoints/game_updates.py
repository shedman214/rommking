"""Version history for hacks and mods that get updated after they were added."""

from datetime import date

from fastapi import HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from decorators.auth import protected_route
from endpoints.responses.base import UTCDatetime
from handler.auth.constants import Scope
from handler.auth.dependencies import visible_rom_or_404
from handler.database.base_handler import sync_session
from models.game_update import GameUpdate
from models.rom import Rom
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/game-updates", tags=["game updates"])
MAX_NOTES = 4000


class GameUpdateSchema(BaseModel):
    id: int
    rom_id: int
    version: str
    title: str
    notes: list[str]
    released_on: date
    created_at: UTCDatetime


class GameUpdateForm(BaseModel):
    version: str = Field(min_length=1, max_length=40)
    title: str = Field(default="", max_length=120)
    notes: list[str] = Field(default_factory=list, max_length=60)
    released_on: date

    @field_validator("title")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()

    @field_validator("version")
    @classmethod
    def _version(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("A version is required")
        return value.strip()

    @field_validator("notes")
    @classmethod
    def _clean_notes(cls, value: list[str]) -> list[str]:
        notes = [line.strip() for line in value if line.strip()]
        if sum(len(line) for line in notes) > MAX_NOTES:
            raise ValueError(f"Notes are limited to {MAX_NOTES} characters")
        return notes


class GameUpdateCreate(GameUpdateForm):
    rom_id: int = Field(gt=0)


def _schema(update: GameUpdate) -> GameUpdateSchema:
    return GameUpdateSchema(
        id=update.id,
        rom_id=update.rom_id,
        version=update.version,
        title=update.title,
        notes=[line for line in update.notes.splitlines() if line.strip()],
        released_on=update.released_on,
        created_at=update.created_at,
    )


def _not_found() -> HTTPException:
    return HTTPException(404, "Game update not found")


@protected_route(router.get, "/rom/{rom_id}", [Scope.ROMS_READ], responses=errors(404))
def list_game_updates(
    request: Request, rom_id: int, response: Response
) -> list[GameUpdateSchema]:
    """List a game's released versions, newest first."""
    response.headers["Cache-Control"] = "no-store"
    with sync_session.begin() as session:
        visible_rom_or_404(request, session.get(Rom, rom_id), rom_id)
        rows = session.scalars(
            select(GameUpdate)
            .where(GameUpdate.rom_id == rom_id)
            .order_by(GameUpdate.released_on.desc(), GameUpdate.id.desc())
        ).all()
        return [_schema(row) for row in rows]


@protected_route(router.post, "", [Scope.USERS_WRITE], responses=errors(404))
def create_game_update(request: Request, data: GameUpdateCreate) -> GameUpdateSchema:
    """Record a new version of a game and what changed in it."""
    with sync_session.begin() as session:
        visible_rom_or_404(request, session.get(Rom, data.rom_id), data.rom_id)
        update = GameUpdate(
            rom_id=data.rom_id,
            version=data.version,
            title=data.title,
            notes="\n".join(data.notes),
            released_on=data.released_on,
        )
        session.add(update)
        session.flush()
        session.refresh(update)
        return _schema(update)


def _owned_update(request: Request, session: Session, update_id: int) -> GameUpdate:
    update = session.get(GameUpdate, update_id)
    if update is None:
        raise _not_found()
    visible_rom_or_404(
        request, session.get(Rom, update.rom_id), "Game update not found"
    )
    return update


@protected_route(router.put, "/{update_id}", [Scope.USERS_WRITE], responses=errors(404))
def edit_game_update(
    request: Request, update_id: int, data: GameUpdateForm
) -> GameUpdateSchema:
    """Correct a recorded version."""
    with sync_session.begin() as session:
        update = _owned_update(request, session, update_id)
        update.version = data.version
        update.title = data.title
        update.notes = "\n".join(data.notes)
        update.released_on = data.released_on
        session.flush()
        session.refresh(update)
        return _schema(update)


@protected_route(
    router.delete, "/{update_id}", [Scope.USERS_WRITE], responses=errors(404)
)
def delete_game_update(request: Request, update_id: int) -> None:
    """Remove a recorded version. The game and its files are not touched."""
    with sync_session.begin() as session:
        session.delete(_owned_update(request, session, update_id))
