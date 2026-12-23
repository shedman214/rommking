"""rommking: "Request this game" — hands a request to ROMarr's wanted list.

ROMarr (the user's Radarr-style ROM manager) monitors the game and starts a
search; RomM picks the game up on its next scan. Configured with the
ROMARR_URL and ROMARR_API_KEY environment variables; without them the
feature reports itself as disabled and the buttons stay hidden.
"""

import os

import httpx
from fastapi import HTTPException, Request, status
from pydantic import BaseModel, Field

from decorators.auth import protected_route
from handler.auth.constants import Scope
from logger.logger import log
from utils.rommking_responses import errors
from utils.router import APIRouter

router = APIRouter(prefix="/game-requests", tags=["game requests"])

ROMARR_URL = os.environ.get("ROMARR_URL", "").rstrip("/")
ROMARR_API_KEY = os.environ.get("ROMARR_API_KEY", "")


class GameRequestIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    platform: str = Field(min_length=1, max_length=120)
    """A platform name ("PlayStation 2") or slug ("ps2")."""
    platform_slug: str | None = Field(default=None, max_length=60)


def _enabled() -> bool:
    return bool(ROMARR_URL and ROMARR_API_KEY)


@protected_route(router.get, "/config", [Scope.ROMS_READ])
def game_requests_config(request: Request) -> dict[str, bool]:
    """Whether game requests are set up (ROMarr is configured)."""
    return {"enabled": _enabled()}


@protected_route(router.post, "", [Scope.ROMS_READ], responses=errors(400, 502, 503))
async def request_game(request: Request, data: GameRequestIn) -> dict[str, object]:
    """Ask ROMarr to find a game: it's added to the wanted list, monitored, and searched."""
    if not _enabled():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Game requests aren't set up"
        )
    candidates = [data.platform]
    if data.platform_slug and data.platform_slug != data.platform:
        candidates.append(data.platform_slug)
    last_error = "ROMarr didn't accept the request"
    async with httpx.AsyncClient(
        base_url=ROMARR_URL, headers={"X-Api-Key": ROMARR_API_KEY}, timeout=30
    ) as client:
        for platform in candidates:
            try:
                r = await client.post(
                    "/api/v1/wanted/add",
                    json={
                        "game": data.title.strip(),
                        "platform": platform,
                        "monitored": True,
                        "search": True,
                    },
                )
            except httpx.HTTPError as exc:
                log.warning(f"Game request to ROMarr failed: {exc}")
                raise HTTPException(
                    status.HTTP_502_BAD_GATEWAY, "ROMarr isn't reachable right now"
                ) from exc
            body = (
                r.json()
                if r.headers.get("content-type", "").startswith("application/json")
                else {}
            )
            if r.status_code == 200 and body.get("ok", True) is not False:
                log.info(
                    f"{request.user.username} requested {data.title} ({platform}) via ROMarr"
                )
                return {
                    "ok": True,
                    "title": data.title,
                    "platform": platform,
                    "romarr": body,
                }
            last_error = str(body.get("error") or body.get("message") or last_error)
            if "unknown platform" not in last_error:
                break
    raise HTTPException(status.HTTP_400_BAD_REQUEST, last_error)
