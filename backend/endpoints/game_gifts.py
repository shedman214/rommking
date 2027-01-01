"""Private, visibility-scoped recommendations between library users."""

from datetime import UTC, datetime, timedelta
from typing import Literal, cast

from fastapi import HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased

from decorators.auth import protected_route
from endpoints.responses.base import UTCDatetime
from endpoints.responses.notification import NotificationSchema
from handler.auth.constants import Scope
from handler.auth.dependencies import get_rom_visibility_filter, visible_rom_or_404
from handler.auth.permissions import compute_oauth_scopes, resolve_permissions
from handler.database import db_notification_handler, db_rom_handler
from handler.database.base_handler import sync_session
from handler.notification_handler import NOTIFICATIONS_NEW_EVENT
from handler.socket_handler import socket_handler
from logger.logger import log
from models.game_gift import GameGift
from models.notification import Notification, NotificationKind, NotificationLevel
from models.rom import Rom
from models.user import User
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/game-gifts", tags=["game gifts"])
SCOPES = [Scope.ROMS_READ, Scope.ROMS_USER_WRITE]
GiftStatus = Literal["pending", "accepted", "playing", "completed", "declined"]
GiftAction = Literal["accepted", "playing", "completed", "declined"]
TRANSITIONS: dict[str, set[str]] = {
    "pending": {"accepted", "declined"},
    "accepted": {"playing", "completed"},
    "playing": {"completed"},
}


class GiftRecipientSchema(BaseModel):
    id: int
    username: str


class GameGiftSchema(BaseModel):
    id: int
    rom_id: int
    name: str
    sender_id: int
    sender_name: str
    recipient_id: int
    recipient_name: str
    message: str
    status: GiftStatus
    created_at: UTCDatetime


class GameGiftCreate(BaseModel):
    rom_id: int = Field(gt=0)
    recipient_id: int = Field(gt=0)
    message: str = Field(default="", max_length=500)


class GameGiftUpdate(BaseModel):
    status: GiftAction


def _not_found() -> HTTPException:
    return HTTPException(404, "Game recommendation not found")


def _eligible(user: User, rom: Rom) -> bool:
    return (
        user.enabled
        and set(SCOPES).issubset(compute_oauth_scopes(user))
        and resolve_permissions(user).rom_visibility.allows(rom)
    )


def _schema(gift: GameGift, name: str, sender: str, recipient: str) -> GameGiftSchema:
    return GameGiftSchema(
        id=gift.id,
        rom_id=gift.rom_id,
        name=name,
        sender_id=gift.sender_id,
        sender_name=sender,
        recipient_id=gift.recipient_id,
        recipient_name=recipient,
        message=gift.message,
        status=cast(GiftStatus, gift.status),
        created_at=gift.created_at,
    )


@protected_route(router.get, "/recipients/{rom_id}", SCOPES, responses=errors(404))
def get_gift_recipients(
    request: Request, rom_id: int, response: Response
) -> list[GiftRecipientSchema]:
    """List players who can see this game and can receive a recommendation."""
    response.headers["Cache-Control"] = "no-store"
    with sync_session.begin() as session:
        rom = visible_rom_or_404(request, session.get(Rom, rom_id), rom_id)
        users = (
            session.scalars(
                select(User)
                .where(User.enabled.is_(True), User.id != request.user.id)
                .order_by(User.username)
            )
            .unique()
            .all()
        )
        return [
            GiftRecipientSchema(id=user.id, username=user.username)
            for user in users
            if _eligible(user, rom)
        ]


@protected_route(router.get, "", SCOPES)
def list_game_gifts(request: Request, response: Response) -> list[GameGiftSchema]:
    """List recommendations the caller sent or received, newest first."""
    response.headers["Cache-Control"] = "no-store"
    sender = aliased(User)
    recipient = aliased(User)
    with sync_session.begin() as session:
        result: list[GameGiftSchema] = []
        for column in (GameGift.recipient_id, GameGift.sender_id):
            rows = session.execute(
                select(GameGift, Rom.name, sender.username, recipient.username)
                .join(Rom, Rom.id == GameGift.rom_id)
                .join(sender, sender.id == GameGift.sender_id)
                .join(recipient, recipient.id == GameGift.recipient_id)
                .where(
                    column == request.user.id,
                    *get_rom_visibility_filter(request).clauses(),
                )
                .order_by(GameGift.created_at.desc(), GameGift.id.desc())
                .limit(100)
            ).all()
            result.extend(
                _schema(gift, name or "", sender_name, recipient_name)
                for gift, name, sender_name, recipient_name in rows
            )
        return result


async def _notify_recipient(user_id: int) -> None:
    """In-app only; no game, sender or message in the notification payload."""
    try:
        [row] = db_notification_handler.add_notifications(
            [
                Notification(
                    user_id=user_id,
                    kind=NotificationKind.GAME_GIFT,
                    level=NotificationLevel.INFO,
                    link="/game-gifts",
                    icon="mdi-gift-outline",
                    data={},
                )
            ]
        )
        await socket_handler.emit_to_user(
            user_id,
            NOTIFICATIONS_NEW_EVENT,
            NotificationSchema.model_validate(row).model_dump(mode="json"),
            scope=Scope.ME_READ,
        )
    except Exception as exc:  # noqa: BLE001
        log.warning(
            f"Game gift notification could not be delivered: {type(exc).__name__}"
        )


@protected_route(
    router.post,
    "",
    SCOPES,
    responses={
        **errors(404, 409),
        429: {"description": "Daily recommendation limit reached."},
    },
)
async def create_game_gift(request: Request, data: GameGiftCreate) -> GameGiftSchema:
    """Recommend a visible game to another eligible player and notify them."""
    if data.recipient_id == request.user.id:
        raise _not_found()
    try:
        with sync_session.begin() as session:
            # Serialize sends by the same account for the rolling daily limit.
            session.execute(
                select(User.id).where(User.id == request.user.id).with_for_update()
            ).scalar_one()
            rom = visible_rom_or_404(
                request, session.get(Rom, data.rom_id), data.rom_id
            )
            recipient = session.get(User, data.recipient_id)
            if recipient is None or not _eligible(recipient, rom):
                raise _not_found()
            count = session.scalar(
                select(func.count(GameGift.id)).where(
                    GameGift.sender_id == request.user.id,
                    GameGift.created_at >= datetime.now(UTC) - timedelta(days=1),
                )
            )
            if (count or 0) >= 20:
                raise HTTPException(429, "Daily recommendation limit reached")
            gift = GameGift(
                rom_id=rom.id,
                sender_id=request.user.id,
                recipient_id=recipient.id,
                message=data.message.strip(),
                status="pending",
            )
            session.add(gift)
            session.flush()
            session.refresh(gift)
            result = _schema(
                gift, rom.name or "", request.user.username, recipient.username
            )
    except IntegrityError as exc:
        raise HTTPException(409, "This game has already been recommended") from exc
    await _notify_recipient(data.recipient_id)
    return result


def _accept(session: Session, gift: GameGift) -> None:
    # Reuse the standard mutation helpers with this transaction, including their
    # cache invalidation and concurrent RomUser creation handling.
    rom_user = db_rom_handler.get_rom_user(
        gift.rom_id, gift.recipient_id, session=session
    ) or db_rom_handler.add_rom_user(gift.rom_id, gift.recipient_id, session=session)
    db_rom_handler.update_rom_user(rom_user.id, {"wishlist": True}, session=session)


@protected_route(router.patch, "/{gift_id}", SCOPES, responses=errors(404, 409))
def update_game_gift(
    request: Request, gift_id: int, data: GameGiftUpdate
) -> GameGiftSchema:
    """Accept, decline or update the progress of a received recommendation."""
    try:
        with sync_session.begin() as session:
            gift = session.scalar(
                select(GameGift)
                .where(GameGift.id == gift_id, GameGift.recipient_id == request.user.id)
                .with_for_update()
            )
            if gift is None:
                raise _not_found()
            rom = visible_rom_or_404(
                request, session.get(Rom, gift.rom_id), "Game recommendation not found"
            )
            sender = session.get(User, gift.sender_id)
            if sender is None:
                raise _not_found()
            if data.status != gift.status:
                if data.status not in TRANSITIONS.get(gift.status, set()):
                    raise HTTPException(409, "Invalid recommendation status change")
                if data.status == "accepted":
                    _accept(session, gift)
                gift.status = data.status
            result = _schema(
                gift, rom.name or "", sender.username, request.user.username
            )
    except IntegrityError as exc:
        raise HTTPException(409, "Please retry the recommendation update") from exc
    if data.status == "accepted":
        # Match the existing wishlist endpoint's collection maintenance.
        from endpoints.roms import (
            ensure_want_to_play_collection,
            refresh_affected_smart_collections,
        )

        ensure_want_to_play_collection(request.user.id)
        refresh_affected_smart_collections([result.rom_id], membership_only=True)
    return result
