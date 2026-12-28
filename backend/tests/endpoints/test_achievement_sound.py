import io
import wave
from pathlib import Path

import pytest
from fastapi import status
from tests.auth_helpers import bearer

from endpoints.achievement_sound import MAX_SOUND_BYTES
from handler.filesystem import fs_asset_handler
from models.user import User


def _wav() -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(8000)
        w.writeframes(b"\x00\x00" * 800)
    return out.getvalue()


@pytest.fixture
def assets(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(fs_asset_handler, "base_path", tmp_path.resolve())
    return tmp_path


def _url(user: User) -> str:
    return f"/api/users/{user.id}/achievement-sound"


def test_upload_play_and_remove_your_own_sound(
    client, viewer_access_token: str, viewer_user: User, assets: Path
):
    headers = bearer(viewer_access_token)
    assert client.get(_url(viewer_user), headers=headers).status_code == 404

    put = client.put(
        _url(viewer_user),
        files={"sound": ("ding.wav", _wav(), "audio/wav")},
        headers=headers,
    )
    assert put.status_code == status.HTTP_204_NO_CONTENT
    folder = assets / fs_asset_handler.build_avatar_path(user=viewer_user)
    assert (folder / "achievement-sound.wav").is_file()

    got = client.get(_url(viewer_user), headers=headers)
    assert got.status_code == 200
    assert got.headers["content-type"] == "audio/wav"
    assert got.content == _wav()

    assert client.delete(_url(viewer_user), headers=headers).status_code == 204
    assert not (folder / "achievement-sound.wav").exists()
    assert client.delete(_url(viewer_user), headers=headers).status_code == 404


def test_a_new_upload_replaces_the_old_one(
    client, viewer_access_token: str, viewer_user: User, assets: Path
):
    folder = assets / fs_asset_handler.build_avatar_path(user=viewer_user)
    folder.mkdir(parents=True)
    (folder / "achievement-sound.mp3").write_bytes(b"ID3old")

    put = client.put(
        _url(viewer_user),
        files={"sound": ("ding.wav", _wav(), "audio/wav")},
        headers=bearer(viewer_access_token),
    )

    assert put.status_code == 204
    assert not (folder / "achievement-sound.mp3").exists()
    assert (folder / "achievement-sound.wav").is_file()


def test_rejects_files_that_are_not_sounds(
    client, viewer_access_token: str, viewer_user: User, assets: Path
):
    put = client.put(
        _url(viewer_user),
        files={"sound": ("evil.mp3", b"<html><script>x</script></html>", "audio/mpeg")},
        headers=bearer(viewer_access_token),
    )
    assert put.status_code == 400


def test_rejects_big_files(
    client, viewer_access_token: str, viewer_user: User, assets: Path
):
    put = client.put(
        _url(viewer_user),
        files={"sound": ("big.mp3", b"ID3" + b"\x00" * MAX_SOUND_BYTES, "audio/mpeg")},
        headers=bearer(viewer_access_token),
    )
    assert put.status_code == 413


def test_nobody_else_can_touch_your_sound(
    client, access_token: str, viewer_user: User, assets: Path
):
    headers = bearer(access_token)  # an admin, but not the owner
    assert client.get(_url(viewer_user), headers=headers).status_code == 403
    put = client.put(
        _url(viewer_user),
        files={"sound": ("ding.wav", _wav(), "audio/wav")},
        headers=headers,
    )
    assert put.status_code == 403
    assert client.delete(_url(viewer_user), headers=headers).status_code == 403
