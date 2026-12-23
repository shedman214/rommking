"""rommking: tell a browser on the home network about the faster LAN address.

When RomM is reached through a tunnel (Cloudflare), a player at home sends
every stream frame out to the internet and back. If ROMKING_LAN_URL is set
(e.g. https://romking-lan.animeking.win:8443) and the request comes from the
same public IP as the server, the client is on the home network, so the UI
offers to switch. The server's public IP is looked up (no personal data sent)
and cached; any failure just means "no hint". A spoofed header can only make
the banner appear, nothing more.
"""

import os
import time

import httpx
from fastapi import Request
from pydantic import BaseModel

from logger.logger import log
from utils.router import APIRouter

router = APIRouter(prefix="/rommking", tags=["rommking"])

LAN_URL = os.environ.get("ROMKING_LAN_URL", "").strip().rstrip("/")
_IP_TTL = 30 * 60
_home_ip: tuple[float, str | None] = (0.0, None)


class LanHint(BaseModel):
    lan_url: str | None
    at_home: bool


def _client_ip(request: Request) -> str | None:
    ip = request.headers.get("cf-connecting-ip")
    if not ip:
        fwd = request.headers.get("x-forwarded-for", "")
        ip = fwd.split(",")[0].strip() if fwd else None
    return ip or (request.client.host if request.client else None)


async def _public_ip() -> str | None:
    global _home_ip
    at, ip = _home_ip
    if ip and time.monotonic() - at < _IP_TTL:
        return ip
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            resp = await client.get("https://api.ipify.org")
        ip = resp.text.strip() if resp.status_code == 200 else None
    except httpx.HTTPError as exc:
        log.debug(f"lan hint: public IP lookup failed: {exc}")
        ip = None
    _home_ip = (time.monotonic(), ip)
    return ip


@router.get("/lan-hint")
async def lan_hint(request: Request) -> LanHint:
    """Whether this browser is on the server's home network, and the LAN address to offer it."""
    if not LAN_URL:
        return LanHint(lan_url=None, at_home=False)
    client = _client_ip(request)
    home = await _public_ip()
    return LanHint(lan_url=LAN_URL, at_home=bool(client and home and client == home))
