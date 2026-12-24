"""rommking: pick a Game Boy Pokémon save for Pokémon Stadium's Transfer Pak."""

from datetime import datetime

from fastapi import HTTPException, Request, status
from pydantic import BaseModel

from decorators.auth import protected_route
from handler.auth.constants import Scope
from handler.auth.dependencies import visible_rom_or_404
from handler.database import db_rom_handler
from islands.streaming import transferpak
from utils.rommking_responses import errors
from utils.router import APIRouter, RomIdPath

router = APIRouter(prefix="/rommking", tags=["rommking"])


class TransferPakSave(BaseModel):
    save_id: int
    rom_id: int
    game: str
    file_name: str
    updated_at: datetime


class TransferPakOptions(BaseModel):
    available: bool
    # 1 = Pokémon Stadium (Red/Blue/Yellow), 2 = Stadium 2 (also Gold/Silver/Crystal).
    generation: int | None = None
    saves: list[TransferPakSave] = []
    chosen_save_id: int | None = None


class TransferPakChoice(BaseModel):
    save_id: int | None = None


@protected_route(
    router.get,
    "/roms/{id}/transferpak",
    [Scope.ROMS_USER_READ],
    responses=errors(404),
)
def get_transferpak(request: Request, id: RomIdPath) -> TransferPakOptions:
    """Whether this game takes a Transfer Pak, and which of your saves fit it."""
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    generation = transferpak.stadium_generation(rom)
    if generation is None:
        return TransferPakOptions(available=False)
    return TransferPakOptions(
        available=True,
        generation=generation,
        saves=[
            TransferPakSave(**s)
            for s in transferpak.eligible_saves(request.user.id, generation)
        ],
        chosen_save_id=transferpak.get_choice(request.user.id, id),
    )


@protected_route(
    router.put,
    "/roms/{id}/transferpak",
    [Scope.ROMS_USER_WRITE],
    responses=errors(400, 404),
)
def set_transferpak(
    request: Request, id: RomIdPath, body: TransferPakChoice
) -> TransferPakOptions:
    """Choose the cartridge for your next stream of this game (or none)."""
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    generation = transferpak.stadium_generation(rom)
    if generation is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "This game has no Transfer Pak"
        )
    if body.save_id is not None and not any(
        s["save_id"] == body.save_id
        for s in transferpak.eligible_saves(request.user.id, generation)
    ):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "That save doesn't fit this game's Transfer Pak",
        )
    transferpak.set_choice(request.user.id, id, body.save_id)
    return get_transferpak(request, id)


class TransferPakLink(BaseModel):
    rom_id: int
    name: str
    platform: str


@protected_route(
    router.get,
    "/roms/{id}/transferpak/links",
    [Scope.ROMS_READ],
    responses=errors(404),
)
def get_transferpak_links(request: Request, id: RomIdPath) -> list[TransferPakLink]:
    """The games this one pairs with over the Transfer Pak, that you can see."""
    rom = visible_rom_or_404(request, db_rom_handler.get_rom(id), id)
    out: list[TransferPakLink] = []
    for game in transferpak.linked_games(rom):
        try:
            visible_rom_or_404(
                request, db_rom_handler.get_rom(game["rom_id"]), game["rom_id"]
            )
        except HTTPException:
            continue
        out.append(TransferPakLink(**game))
    return out
