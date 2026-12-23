"""rommking: metadata keys entered in Settings > Metadata sources."""

import os
import stat
import sys

import pytest
from fastapi import status
from tests.auth_helpers import user_headers

from handler.metadata import meta_moby_handler, meta_ss_handler
from models.user import User
from utils import metadata_credentials as creds


@pytest.fixture(autouse=True)
def _store_in_tmp(tmp_path, monkeypatch):
    (tmp_path / "config").mkdir()
    monkeypatch.setenv("ROMM_BASE_PATH", str(tmp_path))
    for key in creds.KEYS:
        monkeypatch.delenv(key, raising=False)
    # An empty store puts every loaded module on the (now empty) environment.
    creds.save({})
    yield
    if os.path.exists(creds.store_path()):
        os.remove(creds.store_path())
    monkeypatch.undo()
    # Put every module back on the environment's values.
    creds.refresh_if_changed()


def test_saved_key_applies_to_loaded_modules_and_is_never_returned(
    client, admin_user: User
):
    assert not meta_moby_handler.is_enabled()
    resp = client.put(
        "/api/rommking/metadata-credentials/moby",
        headers=user_headers(admin_user),
        json={"values": {"MOBYGAMES_API_KEY": "  moby-secret  "}},
    )
    assert resp.status_code == status.HTTP_200_OK
    field = resp.json()["fields"][0]
    assert field == {
        "key": "MOBYGAMES_API_KEY",
        "secret": True,
        "set": True,
        "source": "saved",
        "value": None,
    }
    assert "moby-secret" not in resp.text
    assert meta_moby_handler.is_enabled()
    assert sys.modules["config"].MOBYGAMES_API_KEY == "moby-secret"
    assert stat.S_IMODE(os.stat(creds.store_path()).st_mode) == 0o600

    listing = client.get(
        "/api/rommking/metadata-credentials", headers=user_headers(admin_user)
    )
    assert "moby-secret" not in listing.text


def test_clearing_falls_back_to_the_environment(client, admin_user: User, monkeypatch):
    monkeypatch.setenv("SCREENSCRAPER_USER", "env-user")
    url = "/api/rommking/metadata-credentials/ss"
    client.put(
        url,
        headers=user_headers(admin_user),
        json={"values": {"SCREENSCRAPER_USER": "me", "SCREENSCRAPER_PASSWORD": "pw"}},
    )
    assert meta_ss_handler.is_enabled()
    body = client.put(
        url,
        headers=user_headers(admin_user),
        json={"values": {"SCREENSCRAPER_USER": None}},
    ).json()
    user = next(f for f in body["fields"] if f["key"] == "SCREENSCRAPER_USER")
    assert user == {
        "key": "SCREENSCRAPER_USER",
        "secret": False,
        "set": True,
        "source": "env",
        "value": "env-user",
    }
    password = next(f for f in body["fields"] if f["key"] == "SCREENSCRAPER_PASSWORD")
    assert password["source"] == "saved"


def test_a_key_of_another_source_is_rejected(client, admin_user: User):
    resp = client.put(
        "/api/rommking/metadata-credentials/moby",
        headers=user_headers(admin_user),
        json={"values": {"IGDB_CLIENT_SECRET": "x"}},
    )
    assert resp.status_code == status.HTTP_400_BAD_REQUEST
    assert creds.load_saved() == {}


def test_an_unknown_source_is_not_found(client, admin_user: User):
    resp = client.put(
        "/api/rommking/metadata-credentials/nope",
        headers=user_headers(admin_user),
        json={"values": {}},
    )
    assert resp.status_code == status.HTTP_404_NOT_FOUND


def test_only_admins_can_read_or_change_keys(client, editor_user: User):
    headers = user_headers(editor_user)
    assert (
        client.get("/api/rommking/metadata-credentials", headers=headers).status_code
        == status.HTTP_403_FORBIDDEN
    )
    assert (
        client.put(
            "/api/rommking/metadata-credentials/moby",
            headers=headers,
            json={"values": {"MOBYGAMES_API_KEY": "x"}},
        ).status_code
        == status.HTTP_403_FORBIDDEN
    )
    assert creds.load_saved() == {}
