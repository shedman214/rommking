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


# ---- Cemu (Wii U) ----
# RetroPad name -> Wii U GamePad mapping id in Cemu's controller profile.
_VPAD_IDS = {"a": 1, "b": 2, "x": 3, "y": 4, "l": 5, "r": 6, "l2": 7, "r2": 8,
             "start": 9, "select": 10, "l3": 15, "r3": 16}


def write_for_cemu() -> None:
    """Rewrite Cemu's player-0 GamePad profile with this player's layout, or put
    the broker's default back when the last session's layout was ours.

    Cemu has one shared profile file, so the layout is applied per launch:
    a player without a layout always gets the defaults again. A profile the
    player edited in Cemu's own GUI (no marker) is only replaced when this
    player sends a layout."""
    import xml.etree.ElementTree as ET
    from .emulators import cemu

    path = cemu.PROFILE_PATH
    marker = path.with_name(path.name + ".rommking")
    ours = marker.exists()
    if not _pending and not ours:
        return
    root = ET.fromstring(cemu._pad_profile_xml().split("\n", 1)[1])
    if _pending:
        default = dict(cemu._VPAD_SDL_MAPPINGS)
        # Pressing `src` sends `dst`: the GamePad's `dst` input reads the
        # physical button that `src` would normally be.
        wanted = {_VPAD_IDS[dst]: default[_VPAD_IDS[src]]
                  for src, dst in _pending.items() if src in _VPAD_IDS and dst in _VPAD_IDS}
        # A physical button that now sends something else stops sending its own input.
        freed = {default[_VPAD_IDS[src]] for src in _pending if src in _VPAD_IDS}
        for entry in root.iter("entry"):
            m = int(entry.findtext("mapping") or 0)
            if m in wanted:
                entry.find("button").text = str(wanted[m])
            elif int(entry.findtext("button") or -1) in freed:
                entry.find("button").text = "-1"
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".xml.part")
    tmp.write_text('<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding="unicode") + "\n")
    tmp.replace(path)
    if _pending:
        marker.write_text("written by rommking for one player's session; reset when the next session has no layout\n")
    else:
        marker.unlink(missing_ok=True)
