from __future__ import annotations

from typing import Literal

from endpoints.responses.base import BaseModel
from endpoints.responses.rom import SimpleRomSchema


class RoulettePickSchema(BaseModel):
    """One Smart Game Roulette pick and why it was made."""

    rom: SimpleRomSchema | None
    """The game, or null when nothing matched."""
    pool: (
        Literal[
            "want_to_play",
            "unfinished",
            "never_played",
            "achievements",
            "coop",
            "for_you",
            "genre",
            "random",
        ]
        | None
    )
    """Where the game came from, which is the reason shown with it."""
    genre: str | None = None
    """For the `genre` pool: the favourite genre the game matches."""
    seed_rom_name: str | None = None
    """For the `for_you` pool: the played game that led to the pick."""
