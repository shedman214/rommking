"""rommking: per-player button layouts for RetroArch sessions.

RomM sends the player's layout in the activate body (`remap`: {"a": "b", ...},
RetroPad button names). Before RetroArch starts, the layout is written as the
core's remap file, config/remaps/<Core>/<Core>.rmp, marked as ours; a launch
without a layout removes only a file we wrote. Per-game remap files (made by
hand) still win, since RetroArch prefers a game remap over a core remap.
"""
from pathlib import Path
from typing import Any, Optional

MARK = "# rommking-player-remap"
REMAP_ROOT = Path("/config/.config/retroarch/config/remaps")
IDS = {"b": 0, "y": 1, "select": 2, "start": 3, "a": 8, "x": 9, "l": 10, "r": 11, "l2": 12, "r2": 13, "l3": 14, "r3": 15}
_pending: dict[str, str] = {}


def set_pending(remap: Optional[dict[str, Any]]) -> None:
    """Remember the layout for the next RetroArch launch (cleared each activate)."""
    _pending.clear()
    for src, dst in (remap or {}).items():
        src, dst = str(src).lower(), str(dst).lower()
        if src in IDS and dst in IDS and src != dst:
            _pending[src] = dst


def _core_name(core: Path) -> Optional[str]:
    info = core.with_suffix(".info")
    try:
        for line in info.read_text(errors="replace").splitlines():
            if line.strip().startswith("corename"):
                name = line.split("=", 1)[1].strip().strip('"')
                return name if name and "/" not in name and ".." not in name else None
    except OSError:
        return None
    return None


def write_for(core: Path) -> None:
    """Write (or clear) the player's layout for this core. Never touches files we did not write."""
    name = _core_name(Path(core))
    if not name:
        return
    path = REMAP_ROOT / name / f"{name}.rmp"
    # A sidecar marks the file as ours: RetroArch may rewrite the .rmp itself and drop the header.
    marker = path.with_name(path.name + ".rommking")
    ours = marker.exists()
    if not _pending:
        if ours:
            path.unlink(missing_ok=True)
            marker.unlink(missing_ok=True)
        return
    if path.exists() and not ours:
        return  # a hand-made core remap: leave it alone
    lines = [MARK]
    for port in range(1, 5):
        lines.append(f'input_libretro_device_p{port} = "1"')
        lines += [f'input_player{port}_btn_{src} = "{IDS[dst]}"' for src, dst in sorted(_pending.items())]
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".rmp.part")
    tmp.write_text("\n".join(lines) + "\n")
    tmp.replace(path)
    marker.write_text("written by rommking for one player's session; removed when the next session has no layout\n")
