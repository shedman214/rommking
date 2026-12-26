"""rommking: the borders a game can be played with, for the player's picker."""

from fastapi import Request
from pydantic import BaseModel

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import visible_rom_or_404
from handler.database import db_rom_handler
from handler.media import bezels
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/roms", tags=["roms"])


class BezelSchema(BaseModel):
    key: str
    """Stable name of the border, kept per game as the player's choice."""
    label: str
    url: str


@protected_route(router.get, "/{id}/bezels", [Scope.ROMS_READ], responses=errors(404))
def get_bezels(request: Request, id: int) -> list[BezelSchema]:
    """Every border this game can be played with, the default first.

    The Bezel Project's border for the game is downloaded the first time it is
    asked for, so the first call for a game can take a moment.
    """
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    out = []
    for option in bezels.options_for(rom):
        if not bezels.ensure_local(option):
            continue
        if url := bezels.url_for(option):
            out.append(BezelSchema(key=option.key, label=option.label, url=url))
    return out
