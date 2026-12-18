"""How many streaming slots each platform has free right now.

For game cards: "Stream · 3 of 5 free" or "Stream · all busy". Counts only,
never who is playing. A slot is busy while a session (or a drain marker)
holds its container.
"""

import asyncio
import time

import httpx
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
    """Of those, the ones online and not running a session right now."""
    online: int
    """Of those, the ones whose host answered a quick check."""


# key -> (checked at, reachable). A probe is a 2 s GET of the broker host;
# any HTTP answer counts as up. Cached so a grid of cards costs one probe
# per host every 30 s.
_REACH: dict[str, tuple[float, bool]] = {}
_REACH_TTL = 30.0


async def _reachable(key: str, url: str | None) -> bool:
    if not url:
        return False
    hit = _REACH.get(key)
    if hit and time.monotonic() - hit[0] < _REACH_TTL:
        return hit[1]
    try:
        async with httpx.AsyncClient(timeout=2.0, verify=False) as client:
            r = await client.get(url if "://" in url else f"http://{url}")
            ok = r.status_code < 500
    except httpx.HTTPError:
        ok = False
    _REACH[key] = (time.monotonic(), ok)
    return ok


@protected_route(router.get, "/availability", [Scope.ROMS_READ])
async def get_availability(request: Request) -> list[PlatformAvailability]:
    """Free streaming slots per platform, for availability hints on game cards."""
    if not streaming_enabled() or not access.can_see_streaming(request):
        return []
    busy: dict[str, bool] = {}
    up: dict[str, bool] = {}
    per_platform: dict[str, list[str]] = {}
    groups = {k: e for k, e in containers_by_key().items() if k}  # no host scheme: unclaimable
    reach = await asyncio.gather(
        *(_reachable(k, e[0].broker_host or e[0].host) for k, e in groups.items())
    )
    for (key, entries), ok in zip(groups.items(), reach, strict=True):
        up[key] = ok
        busy[key] = bool(await get_session(key))
        for entry in entries:
            if access.platform_is_visible(request, entry.platform):
                per_platform.setdefault(entry.platform, []).append(key)
    out = []
    for platform, keys in sorted(per_platform.items()):
        ks = set(keys)
        out.append(
            PlatformAvailability(
                platform=platform,
                total=len(ks),
                online=sum(1 for k in ks if up[k]),
                free=sum(1 for k in ks if up[k] and not busy[k]),
            )
        )
    return out
