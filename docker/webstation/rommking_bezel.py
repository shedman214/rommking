"""rommking: draw the game's border (bezel) around streamed RetroArch games.

RomM sends the game's borders in the activate body: `bezels`, a list of
{key, label, png (base64)} in its preferred order, or the older single
`bezel`. They are written next to RetroArch's config as one overlay cfg:
overlays 0..n-1 are the borders and overlay n is empty (Off). RetroArch's
OVERLAY_NEXT command steps to the next overlay and wraps, so picking a border
sends it as many times as it takes to get there. Nothing sent means the
overlay is switched off for the session.

Other emulators (PCSX2, Dolphin...) have no overlays, so for them the borders
stay here and the stream page draws the picked one over the video ("client"
mode): GET /api/session/bezel/{i}/image serves it, and picking only moves the
index.
"""

import base64
import logging
from pathlib import Path
from typing import Any, Optional

log = logging.getLogger(__name__)

DIR = Path("/config/.retroarch/rommking-bezel")
CFG = DIR / "bezel.cfg"
MAX_BYTES = 12 * 1024 * 1024
# Each border is held in RetroArch's memory as a full-size picture.
MAX_OPTIONS = 8
_pending: list[tuple[str, str, bytes]] = []
# current: index of the overlay showing; len(options) means Off.
# client: the stream page draws the border (not RetroArch).
state: dict[str, Any] = {
    "available": False,
    "on": False,
    "options": [],
    "current": 0,
    "last": 0,
    "client": False,
}


def _decode(b64: Optional[str]) -> Optional[bytes]:
    if not b64:
        return None
    try:
        data = base64.b64decode(b64, validate=True)
    except Exception:
        log.warning("bezel: not valid base64, ignored")
        return None
    if len(data) > MAX_BYTES or not data.startswith(b"\x89PNG"):
        log.warning("bezel: not a PNG or too large, ignored")
        return None
    return data


def set_pending(
    b64: Optional[str], options: Optional[list[dict[str, Any]]] = None
) -> None:
    global _pending
    _pending = []
    for option in (options or [])[:MAX_OPTIONS]:
        if not isinstance(option, dict):
            continue
        key = str(option.get("key") or "")[:64]
        label = str(option.get("label") or key)[:80]
        data = _decode(option.get("png"))
        if key and data:
            _pending.append((key, label, data))
    if not _pending and (data := _decode(b64)):
        _pending.append(("border", "Border", data))
    # Until a RetroArch launch takes them as overlays, the page draws them.
    state.update(
        available=bool(_pending),
        on=bool(_pending),
        options=[{"key": k, "label": label} for k, label, _ in _pending],
        current=0,
        last=0,
        client=bool(_pending),
    )


def image(index: int) -> Optional[bytes]:
    """The PNG of border `index`, for the stream page to draw."""
    if 0 <= index < len(_pending):
        return _pending[index][2]
    return None


def apply(cfg_path: Path) -> None:
    """Append the overlay settings for this launch to the broker's cfg."""
    lines = []
    if _pending:
        DIR.mkdir(parents=True, exist_ok=True)
        for old in DIR.glob("bezel*.png"):
            old.unlink(missing_ok=True)
        count = len(_pending)
        cfg = [f"overlays = {count + 1}"]
        for i, (_key, _label, data) in enumerate(_pending):
            png = DIR / f"bezel{i}.png"
            png.write_bytes(data)
            cfg += [
                f'overlay{i}_overlay = "{png}"',
                f"overlay{i}_full_screen = true",
                f"overlay{i}_normalized = true",
                f"overlay{i}_descs = 0",
            ]
        cfg += [f"overlay{count}_full_screen = true", f"overlay{count}_descs = 0"]
        CFG.write_text("\n".join(cfg) + "\n")
        lines = [
            'input_overlay_enable = "true"',
            f'input_overlay = "{CFG}"',
            'input_overlay_opacity = "1.000000"',
            'input_overlay_hide_in_menu = "true"',
            'input_overlay_show_mouse_cursor = "false"',
            'input_overlay_auto_scale = "false"',
        ]
        state.update(
            available=True,
            on=True,
            options=[{"key": k, "label": label} for k, label, _ in _pending],
            current=0,
            last=0,
            client=False,
        )
        log.info("bezel: %d border(s) for this session", count)
    else:
        lines = ['input_overlay_enable = "false"']
        state.update(
            available=False, on=False, options=[], current=0, last=0, client=False
        )
    with open(cfg_path, "a") as f:
        f.write("\n# rommking: game border\n" + "\n".join(lines) + "\n")


def steps_to(target: int) -> int:
    """How many OVERLAY_NEXT presses move from the current overlay to `target`."""
    total = len(state["options"]) + 1
    return (target - int(state["current"])) % total


def moved_to(target: int) -> None:
    off = len(state["options"])
    state["current"] = target
    state["on"] = target != off
    if target != off:
        state["last"] = target
