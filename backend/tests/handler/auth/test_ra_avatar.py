import io
from collections.abc import Callable
from pathlib import Path

import httpx2
import pytest
from PIL import Image

from handler.auth import ra_avatar
from handler.auth.ra_avatar import discard_ra_avatar, sync_ra_avatar
from handler.database import db_user_handler
from handler.filesystem import fs_asset_handler
from models.user import User


def _png(color: tuple[int, int, int]) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (4, 4), color).save(buf, format="PNG")
    return buf.getvalue()


OWN = _png((200, 0, 0))
PLACEHOLDER = _png((90, 90, 90))


@pytest.fixture(autouse=True)
def assets_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    base = tmp_path.resolve()
    monkeypatch.setattr(fs_asset_handler, "base_path", base)
    return base


def _serve(
    monkeypatch: pytest.MonkeyPatch,
    handler: Callable[[httpx2.Request], httpx2.Response],
) -> list[httpx2.Request]:
    requests: list[httpx2.Request] = []

    def record(request: httpx2.Request) -> httpx2.Response:
        requests.append(request)
        return handler(request)

    monkeypatch.setattr(
        ra_avatar,
        "create_httpx_async_client",
        lambda **_: httpx2.AsyncClient(transport=httpx2.MockTransport(record)),
    )
    return requests


def _ra_site(own: bytes) -> Callable[[httpx2.Request], httpx2.Response]:
    def answer(request: httpx2.Request) -> httpx2.Response:
        if request.url.path.endswith("/_User.png"):
            return httpx2.Response(200, content=PLACEHOLDER)
        return httpx2.Response(200, content=own)

    return answer


def _linked(user: User, avatar_path: str = "") -> User:
    db_user_handler.update_user(
        user.id, {"ra_username": "Hunter", "avatar_path": avatar_path}
    )
    reloaded = db_user_handler.get_user(user.id)
    assert reloaded
    return reloaded


async def test_takes_the_ra_picture_without_an_avatar(
    monkeypatch: pytest.MonkeyPatch, assets_dir: Path, viewer_user: User
):
    requests = _serve(monkeypatch, _ra_site(OWN))

    await sync_ra_avatar(_linked(viewer_user))

    avatar_path = db_user_handler.get_user(viewer_user.id).avatar_path
    assert avatar_path.endswith("/profile/ra-avatar.png")
    assert (assets_dir / avatar_path).read_bytes() == OWN
    assert requests[0].url.path == "/UserPic/Hunter.png"


async def test_skips_the_ra_placeholder(
    monkeypatch: pytest.MonkeyPatch, viewer_user: User
):
    _serve(monkeypatch, _ra_site(PLACEHOLDER))

    await sync_ra_avatar(_linked(viewer_user))

    assert db_user_handler.get_user(viewer_user.id).avatar_path == ""


async def test_keeps_an_uploaded_avatar(
    monkeypatch: pytest.MonkeyPatch, viewer_user: User
):
    requests = _serve(monkeypatch, _ra_site(OWN))
    user = _linked(viewer_user, "users/x/profile/avatar.png")

    await sync_ra_avatar(user)

    assert requests == []
    assert (
        db_user_handler.get_user(viewer_user.id).avatar_path
        == "users/x/profile/avatar.png"
    )


async def test_an_unreachable_ra_changes_nothing(
    monkeypatch: pytest.MonkeyPatch, viewer_user: User
):
    _serve(monkeypatch, lambda _: httpx2.Response(503))

    await sync_ra_avatar(_linked(viewer_user))

    assert db_user_handler.get_user(viewer_user.id).avatar_path == ""


async def test_discards_only_an_ra_avatar(assets_dir: Path):
    kept = assets_dir / "users/x/profile/avatar.png"
    gone = assets_dir / "users/x/profile/ra-avatar.png"
    for path in (kept, gone):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(OWN)

    await discard_ra_avatar("users/x/profile/avatar.png")
    await discard_ra_avatar("users/x/profile/ra-avatar.png")

    assert kept.exists()
    assert not gone.exists()
