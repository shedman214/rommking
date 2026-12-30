from fastapi.testclient import TestClient
from tests.auth_helpers import hide, user_headers
from tests.factories import make_rom_file

from models.permission import PermEntity
from models.rom import Rom, RomFileCategory
from models.user import User


def test_catalog_requires_exact_file_and_admin_review(
    client: TestClient,
    admin_user: User,
    editor_user: User,
    viewer_user: User,
    rom: Rom,
):
    file = make_rom_file(
        rom, "test.bin", sha1_hash="a" * 40, category=RomFileCategory.GAME
    )
    url = f"/api/roms/{rom.id}/cheat-catalog"
    editor = user_headers(editor_user)
    viewer = user_headers(viewer_user)
    admin = user_headers(admin_user)
    payload = {
        "file_id": file.id,
        "file_sha1": "a" * 40,
        "title": "Example",
        "code": "EXAMPLE-CODE",
        "format": "other",
        "source": "Original reference",
    }
    assert (
        client.post(
            url, json=payload | {"file_sha1": "b" * 40}, headers=editor
        ).status_code
        == 409
    )
    created = client.post(url, json=payload, headers=editor)
    assert created.status_code == 200
    record = created.json()
    assert record["status"] == "pending"
    review = f"{url}/{record['id']}/review"
    assert client.get(url, headers=viewer).json()["entries"] == []
    assert client.get(url, headers=editor).json()["entries"] == [record]
    assert client.get(url, headers=admin).json()["entries"] == [record]
    assert (
        client.put(review, json={"status": "approved"}, headers=editor).status_code
        == 403
    )
    approved = client.put(review, json={"status": "approved"}, headers=admin)
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    visible = client.get(url, headers=viewer)
    assert visible.json()["entries"] == [approved.json()]
    assert visible.headers["cache-control"] == "no-store"
    assert (
        client.put(review, json={"status": "rejected"}, headers=admin).status_code
        == 200
    )
    assert client.get(url, headers=viewer).json()["entries"] == []
    hide(PermEntity.ROMS, rom.id, user_id=editor_user.id)
    editor = user_headers(editor_user)
    assert client.get(url, headers=editor).status_code == 404
    assert client.post(url, json=payload, headers=editor).status_code == 404
