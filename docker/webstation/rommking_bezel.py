"""rommking: draw the game's border (bezel) around streamed RetroArch games.

RomM sends the border PNG (base64) in the activate body. It is written next to
RetroArch's config with a two-overlay cfg: overlay 0 is the border, overlay 1
is empty, so RetroArch's OVERLAY_NEXT command switches the border off and on.
No border sent means the overlay is switched off for the session.
"""
import base64
import logging
from pathlib import Path
from typing import Optional

log = logging.getLogger(__name__)

DIR = Path("/config/.retroarch/rommking-bezel")
PNG = DIR / "bezel.png"
CFG = DIR / "bezel.cfg"
MAX_BYTES = 12 * 1024 * 1024
_pending: Optional[bytes] = None
state = {"available": False, "on": False}


def set_pending(b64: Optional[str]) -> None:
    global _pending
    _pending = None
    if not b64:
        return
    try:
        data = base64.b64decode(b64, validate=True)
    except Exception:
        log.warning("bezel: not valid base64, ignored")
        return
    if len(data) > MAX_BYTES or not data.startswith(b"\x89PNG"):
        log.warning("bezel: not a PNG or too large, ignored")
        return
    _pending = data


def apply(cfg_path: Path) -> None:
    """Append the overlay settings for this launch to the broker's cfg."""
    lines = []
    if _pending:
        DIR.mkdir(parents=True, exist_ok=True)
        PNG.write_bytes(_pending)
        CFG.write_text(
            "overlays = 2\n"
            f'overlay0_overlay = "{PNG}"\n'
            "overlay0_full_screen = true\n"
            "overlay0_normalized = true\n"
            "overlay0_descs = 0\n"
            "overlay1_full_screen = true\n"
            "overlay1_descs = 0\n"
        )
        lines = [
            'input_overlay_enable = "true"',
            f'input_overlay = "{CFG}"',
            'input_overlay_opacity = "1.000000"',
            'input_overlay_hide_in_menu = "true"',
            'input_overlay_show_mouse_cursor = "false"',
            'input_overlay_auto_scale = "false"',
        ]
        state.update(available=True, on=True)
        log.info("bezel: border on for this session (%d bytes)", len(_pending))
    else:
        lines = ['input_overlay_enable = "false"']
        state.update(available=False, on=False)
    with open(cfg_path, "a") as f:
        f.write("\n# rommking: game border\n" + "\n".join(lines) + "\n")
