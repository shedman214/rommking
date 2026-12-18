"""How many streaming slots each platform has free right now.

For game cards: "Stream · 3 of 5 free" or "Stream · all busy". Counts only,
never who is playing. A slot is busy while a session (or a drain marker)
holds its container.
"""

from fastapi import Request
from pydantic import BaseModel

from decorators.auth import protected_route
from handler.auth.constants import Scope
from islands.streaming.config import containers_by_key, streaming_enabled
from islands.streaming.session_store import get_session
from islands.streaming.sessions import access
from utils.router import APIRouter

router = APIRouter()


class PlatformAvailability(BaseModel):
    platform: str
    total: int
    """Containers that can stream this platform."""
    free: int
    """Of those, the ones not running a session right now."""


@protected_route(router.get, "/availability", [Scope.ROMS_READ])
async def get_availability(request: Request) -> list[PlatformAvailability]:
    """Free streaming slots per platform, for availability hints on game cards."""
    if not streaming_enabled() or not access.can_see_streaming(request):
        return []
    busy: dict[str, bool] = {}
    per_platform: dict[str, list[str]] = {}
    for key, entries in containers_by_key().items():
        if not key:
            continue  # unclaimable (no host scheme)
        if key not in busy:
            busy[key] = bool(await get_session(key))
        for entry in entries:
            if access.platform_is_visible(request, entry.platform):
                per_platform.setdefault(entry.platform, []).append(key)
    return [
        PlatformAvailability(
            platform=platform,
            total=len(set(keys)),
            free=sum(1 for k in set(keys) if not busy[k]),
        )
        for platform, keys in sorted(per_platform.items())
    ]
