from collections.abc import Sequence
from typing import TypedDict, Unpack

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from decorators.database import INJECTED_SESSION, begin_session
from handler.auth.rom_visibility import RomVisibilityFilter
from models.cheat_code import CHEAT_CODES_PER_ROM, CheatCode
from models.user import User

from .base_handler import DBBaseHandler, affected_rows


class CheatCodeValues(TypedDict):
    title: str
    code: str
    category: str
    version: str
    favorite: bool


class DBCheatCodesHandler(DBBaseHandler):
    @begin_session
    def list_codes(
        self,
        user_id: int,
        rom_id: int,
        visibility: RomVisibilityFilter,
        session: Session = INJECTED_SESSION,
    ) -> Sequence[CheatCode]:
        query = select(CheatCode).where(
            CheatCode.user_id == user_id, CheatCode.rom_id == rom_id
        )
        query = visibility.restrict(query, CheatCode.rom_id)
        return session.scalars(query.order_by(CheatCode.id)).all()

    @begin_session
    def create_code(
        self,
        user_id: int,
        rom_id: int,
        session: Session = INJECTED_SESSION,
        **values: Unpack[CheatCodeValues],
    ) -> CheatCode | None:
        # Serialize creates for this account so concurrent devices respect the cap.
        session.scalar(select(User.id).where(User.id == user_id).with_for_update())
        count = session.scalar(
            select(func.count(CheatCode.id)).where(
                CheatCode.user_id == user_id, CheatCode.rom_id == rom_id
            )
        )
        if (count or 0) >= CHEAT_CODES_PER_ROM:
            return None
        code = CheatCode(user_id=user_id, rom_id=rom_id, **values)
        session.add(code)
        session.flush()
        return code

    @begin_session
    def update_code(
        self,
        user_id: int,
        rom_id: int,
        code_id: int,
        visibility: RomVisibilityFilter,
        session: Session = INJECTED_SESSION,
        **values: Unpack[CheatCodeValues],
    ) -> CheatCode | None:
        query = select(CheatCode).where(
            CheatCode.user_id == user_id,
            CheatCode.rom_id == rom_id,
            CheatCode.id == code_id,
        )
        code = session.scalar(visibility.restrict(query, CheatCode.rom_id))
        if code is None:
            return None
        code.title = values["title"]
        code.code = values["code"]
        code.category = values["category"]
        code.version = values["version"]
        code.favorite = values["favorite"]
        session.flush()
        return code

    @begin_session
    def delete_code(
        self,
        user_id: int,
        rom_id: int,
        code_id: int,
        visibility: RomVisibilityFilter,
        session: Session = INJECTED_SESSION,
    ) -> bool:
        query = select(CheatCode.id).where(
            CheatCode.user_id == user_id,
            CheatCode.rom_id == rom_id,
            CheatCode.id == code_id,
        )
        visible_ids = visibility.restrict(query, CheatCode.rom_id)
        # The owner and ROM constraints are still checked on the delete itself.
        if session.scalar(visible_ids) is None:
            return False
        result = session.execute(
            delete(CheatCode).where(
                CheatCode.user_id == user_id,
                CheatCode.rom_id == rom_id,
                CheatCode.id == code_id,
            )
        )
        return affected_rows(result) > 0


db_cheat_codes_handler = DBCheatCodesHandler()
