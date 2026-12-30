from typing import Annotated, Literal

from pydantic import Field, StringConstraints

from endpoints.responses.base import BaseModel
from models.cheat_code import (
    CHEAT_CATEGORY_MAX_LENGTH,
    CHEAT_CODE_MAX_LENGTH,
    CHEAT_TITLE_MAX_LENGTH,
)

Sha1 = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{40}$")]
CheatFormat = Literal[
    "button-combination",
    "game-genie",
    "gameshark",
    "action-replay",
    "codebreaker",
    "other",
]


class CheatCatalogPayload(BaseModel):
    file_id: Annotated[int, Field(ge=1)]
    file_sha1: Sha1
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
    format: CheatFormat
    source: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)
    ]


class CheatCatalogEntrySchema(BaseModel):
    id: int
    file_sha1: str
    title: str
    code: str
    category: str
    format: str
    source: str
    status: str


class CheatCatalogFileSchema(BaseModel):
    id: int
    file_name: str
    file_sha1: str


class CheatCatalogSchema(BaseModel):
    files: list[CheatCatalogFileSchema]
    entries: list[CheatCatalogEntrySchema]


class CheatCatalogReview(BaseModel):
    status: Literal["approved", "rejected"]


class CheatCatalogImportItem(BaseModel):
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
    format: CheatFormat


class CheatCatalogImportPayload(BaseModel):
    file_id: Annotated[int, Field(ge=1)]
    file_sha1: Sha1
    license: Literal["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0"]
    source: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=220)
    ]
    attribution_confirmed: Literal[True]
    entries: Annotated[list[CheatCatalogImportItem], Field(min_length=1, max_length=50)]


class CheatCatalogImportResult(BaseModel):
    imported: int
    skipped: int
