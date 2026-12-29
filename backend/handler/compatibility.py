"""rommking: what a game needs to play, and how its streamed launches went."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from decorators.database import INJECTED_SESSION, begin_session
from handler.auth.rom_visibility import RomVisibilityFilter
from logger.logger import log
from models.firmware import Firmware
from models.launch_event import LaunchEvent
from models.platform import Platform
from models.rom import Rom

# Emulators for these platforms will not boot without the console's BIOS.
BIOS_REQUIRED_PLATFORMS = frozenset(
    {
        "3do",
        "neo-geo-cd",
        "pc-fx",
        "ps2",
        "psx",
        "saturn",
        "segacd",
        "turbografx-cd",
        "xbox",
    }
)
DETAIL_MAX = 500
FAILURE_WINDOW = timedelta(days=30)


@begin_session
def record_launch(
    rom_id: int,
    user_id: int | None,
    platform_slug: str,
    ok: bool,
    detail: str | None = None,
    session: Session = INJECTED_SESSION,
) -> None:
    session.add(
        LaunchEvent(
            rom_id=rom_id,
            user_id=user_id,
            platform_slug=platform_slug[:100],
            ok=ok,
            detail=(detail or None) and detail[:DETAIL_MAX],
        )
    )


def record_launch_safely(
    rom_id: int, user_id: int | None, platform_slug: str, ok: bool, detail: str | None
) -> None:
    """Record a launch; a failed write must never fail the launch itself."""
    try:
        record_launch(rom_id, user_id, platform_slug, ok, detail)
    except Exception:
        log.exception("could not record launch for rom %s", rom_id)


@dataclass(frozen=True)
class LaunchSummary:
    ok: bool
    detail: str | None
    at: datetime
    failures_since_success: int


@begin_session
def launch_summary(
    rom_id: int, session: Session = INJECTED_SESSION
) -> LaunchSummary | None:
    last = session.scalars(
        select(LaunchEvent)
        .where(LaunchEvent.rom_id == rom_id)
        .order_by(LaunchEvent.id.desc())
        .limit(1)
    ).first()
    if last is None:
        return None
    # Ids, not timestamps: launches can share a second.
    last_ok_id = session.scalar(
        select(func.max(LaunchEvent.id)).where(
            LaunchEvent.rom_id == rom_id, LaunchEvent.ok.is_(True)
        )
    )
    since = select(func.count()).where(
        LaunchEvent.rom_id == rom_id, LaunchEvent.ok.is_(False)
    )
    if last_ok_id is not None:
        since = since.where(LaunchEvent.id > last_ok_id)
    return LaunchSummary(
        ok=last.ok,
        detail=last.detail,
        at=last.created_at,
        failures_since_success=int(session.scalar(since) or 0),
    )


@begin_session
def firmware_count(platform_id: int, session: Session = INJECTED_SESSION) -> int:
    return int(
        session.scalar(
            select(func.count()).where(
                Firmware.platform_id == platform_id,
                Firmware.missing_from_fs.is_(False),
            )
        )
        or 0
    )


@dataclass(frozen=True)
class FailingGame:
    rom_id: int
    name: str
    platform_name: str
    failures: int
    detail: str | None
    at: datetime


@begin_session
def failing_games(
    visibility: RomVisibilityFilter,
    limit: int = 60,
    now: datetime | None = None,
    session: Session = INJECTED_SESSION,
) -> list[FailingGame]:
    """Games whose latest streamed launch, within the window, failed."""
    cutoff = (now or datetime.now(timezone.utc)) - FAILURE_WINDOW
    latest = (
        select(
            LaunchEvent.rom_id,
            func.max(LaunchEvent.id).label("last_id"),
            func.sum(case((LaunchEvent.ok.is_(False), 1), else_=0)).label(
                "failures"
            ),
        )
        .where(LaunchEvent.created_at >= cutoff)
        .group_by(LaunchEvent.rom_id)
        .subquery()
    )
    rows = session.execute(
        select(Rom, Platform, LaunchEvent, latest.c.failures)
        .join(latest, latest.c.rom_id == Rom.id)
        .join(LaunchEvent, LaunchEvent.id == latest.c.last_id)
        .join(Platform, Platform.id == Rom.platform_id)
        .where(LaunchEvent.ok.is_(False), *visibility.clauses())
        .order_by(LaunchEvent.id.desc())
        .limit(limit)
    ).all()
    return [
        FailingGame(
            rom_id=rom.id,
            name=rom.name or rom.fs_name_no_ext,
            platform_name=platform.custom_name or platform.name,
            failures=int(failures or 0),
            detail=event.detail,
            at=event.created_at,
        )
        for rom, platform, event, failures in rows
    ]
