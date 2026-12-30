from typing import Annotated

from pydantic import StringConstraints

from endpoints.responses.base import BaseModel
from handler.database.cheat_codes_handler import CheatCodeValues
from models.cheat_code import (
    CHEAT_CATEGORY_MAX_LENGTH,
    CHEAT_CODE_MAX_LENGTH,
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

    def values(self) -> CheatCodeValues:
        return {
            "title": self.title,
            "code": self.code,
            "category": self.category,
            "version": self.version,
            "favorite": self.favorite,
        }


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
        )
