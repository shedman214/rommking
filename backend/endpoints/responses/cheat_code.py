from typing import Annotated

from pydantic import StringConstraints

from endpoints.responses.base import BaseModel
from handler.database.cheat_codes_handler import CheatCodeValues
from models.cheat_code import (
    CHEAT_BUTTONS_MAX_LENGTH,
    CHEAT_CATEGORY_MAX_LENGTH,
    CHEAT_CODE_MAX_LENGTH,
    CHEAT_DESCRIPTION_MAX_LENGTH,
    CHEAT_TITLE_MAX_LENGTH,
    CHEAT_VERSION_MAX_LENGTH,
    CheatCode,
)


class CheatCodePayload(BaseModel):
    title: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=CHEAT_TITLE_MAX_LENGTH
        ),
    ]
    code: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=CHEAT_CODE_MAX_LENGTH
        ),
    ]
    category: Annotated[
        str,
        StringConstraints(strip_whitespace=True, max_length=CHEAT_CATEGORY_MAX_LENGTH),
    ] = ""
    version: Annotated[
        str,
        StringConstraints(strip_whitespace=True, max_length=CHEAT_VERSION_MAX_LENGTH),
    ] = ""
    favorite: bool = False
    is_public: bool = False
    description: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, max_length=CHEAT_DESCRIPTION_MAX_LENGTH
        ),
    ] = ""
    buttons: Annotated[
        str,
        StringConstraints(strip_whitespace=True, max_length=CHEAT_BUTTONS_MAX_LENGTH),
    ] = ""

    def values(self) -> CheatCodeValues:
        return {
            "title": self.title,
            "code": self.code,
            "category": self.category,
            "version": self.version,
            "favorite": self.favorite,
            "is_public": self.is_public,
            "description": self.description,
            "buttons": self.buttons,
        }


class CheatSharingPayload(BaseModel):
    is_public: bool


class CheatSharingSchema(BaseModel):
    updated: int


class CheatCodeSchema(CheatCodePayload):
    id: int

    @classmethod
    def from_code(cls, entry: CheatCode) -> "CheatCodeSchema":
        return cls(
            id=entry.id,
            title=entry.title,
            code=entry.code,
            category=entry.category,
            version=entry.version,
            favorite=entry.favorite,
            is_public=entry.is_public,
            description=entry.description or "",
            buttons=entry.buttons or "",
        )


class SharedCheatCodeSchema(BaseModel):
    """A cheat another user shared for the game; read-only for the caller."""

    id: int
    title: str
    code: str
    category: str
    version: str
    owner: str
    description: str = ""
    buttons: str = ""

    @classmethod
    def from_row(cls, entry: CheatCode, owner: str) -> "SharedCheatCodeSchema":
        return cls(
            id=entry.id,
            title=entry.title,
            code=entry.code,
            category=entry.category,
            version=entry.version,
            owner=owner,
            description=entry.description or "",
            buttons=entry.buttons or "",
        )


# rommking: libretro cheat files for a game, and one file's content.
class LibretroCheatsSchema(BaseModel):
    system: str | None
    matches: list[str]
    name: str | None
    content: str | None


class CheatPagePayload(BaseModel):
    url: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2048)]


# rommking: one cheat page read by the server for the caller.
class CheatPageSchema(BaseModel):
    url: str
    html: str
