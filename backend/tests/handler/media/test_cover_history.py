from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image

from handler.filesystem import fs_resource_handler
from handler.media import cover_history
from models.rom import Rom


def png(colour: str) -> bytes:
    buf = BytesIO()
    Image.new("RGB", (4, 6), colour).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def resources(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(fs_resource_handler, "base_path", tmp_path)
    return tmp_path


def set_cover(resources: Path, rom: Rom, data: bytes, ext: str = "png") -> Path:
    folder = resources / rom.fs_resources_path / "cover"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"big.{ext}"
    path.write_bytes(data)
    return path


def test_a_rom_without_a_cover_keeps_nothing(resources: Path, rom: Rom):
    assert cover_history.snapshot(rom) is None
    assert cover_history.entries(rom) == []


def test_the_current_cover_is_kept_with_a_url(resources: Path, rom: Rom):
    set_cover(resources, rom, png("red"))
    entry = cover_history.snapshot(rom)
    assert entry is not None
    assert entry.path.read_bytes() == png("red")
    assert entry.url.startswith("/assets/romm/resources/")
    assert entry.url.endswith(f"/{cover_history.HISTORY_DIR}/{entry.name}")
    assert cover_history.entries(rom) == [entry]


def test_the_same_cover_is_not_kept_twice(resources: Path, rom: Rom):
    set_cover(resources, rom, png("red"))
    cover_history.snapshot(rom)
    assert cover_history.snapshot(rom) is None
    assert len(cover_history.entries(rom)) == 1


def test_only_the_newest_covers_stay(resources: Path, rom: Rom):
    colours = ["red", "green", "blue", "white", "black", "yellow", "purple"]
    for colour in colours:
        set_cover(resources, rom, png(colour))
        cover_history.snapshot(rom)
    kept = cover_history.entries(rom)
    assert len(kept) == cover_history.KEEP
    assert kept[0].path.read_bytes() == png("purple")
    assert kept[-1].path.read_bytes() == png("blue")


def test_the_original_is_kept_rather_than_its_webp_copy(resources: Path, rom: Rom):
    set_cover(resources, rom, png("red"))
    set_cover(resources, rom, b"webp copy", ext="webp")
    entry = cover_history.snapshot(rom)
    assert entry is not None
    assert entry.name.endswith(".png")


@pytest.mark.parametrize("name", ["../big.png", "big.png", "20261230T1200000000.exe"])
def test_find_refuses_other_names(resources: Path, rom: Rom, name: str):
    set_cover(resources, rom, png("red"))
    cover_history.snapshot(rom)
    assert cover_history.find(rom, name) is None
