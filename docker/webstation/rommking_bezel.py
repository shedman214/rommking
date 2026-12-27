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

Each border's hole (its "window", in 1920x1080 screen pixels) is measured. A
border whose hole is smaller than the screen height (a drawn console, say)
gets RetroArch's custom viewport at launch, so the game sits inside the hole.
RetroArch cannot move its viewport while running, so when the player switches
to a border whose hole does not match, RetroArch's overlay goes to Off and the
stream page draws that border and fits the picture into its hole ("draw").
"""

import base64
import io
import logging
from pathlib import Path
from typing import Any, Optional

log = logging.getLogger(__name__)

DIR = Path("/config/.retroarch/rommking-bezel")
CFG = DIR / "bezel.cfg"
MAX_BYTES = 12 * 1024 * 1024
# Each border is held in RetroArch's memory as a full-size picture.
MAX_OPTIONS = 8
# The stream's screen; overlays are stretched over all of it.
SCREEN_W, SCREEN_H = 1920, 1080
# A hole this tall is "full height": RetroArch's own placement already fits it.
FULL_HEIGHT = 1040
# Holes closer than this (screen pixels, every edge) count as the same place.
SAME_WINDOW = 12
# RetroArch's aspect_ratio_index for "Custom" (custom_viewport_*).
ASPECT_CUSTOM = 23
_pending: list[tuple[str, str, bytes]] = []
_windows: list[Optional[tuple[int, int, int, int]]] = []
# current: index of the border picked; len(options) means Off.
# client: the stream page draws every border (the emulator has no overlays).
# ra: the RetroArch overlay showing (len(options) is its empty Off overlay).
# draw: the page draws the current border, fitting the picture from `game`
#   (where RetroArch puts it) into that border's window.
state: dict[str, Any] = {
    "available": False,
    "on": False,
    "options": [],
    "current": 0,
    "last": 0,
    "client": False,
    "ra": 0,
    "draw": False,
    "game": None,
}


def window_of(data: bytes) -> Optional[tuple[int, int, int, int]]:
    """The see-through hole in the middle of a border, as (x, y, w, h) on screen."""
    try:
        from PIL import Image

        with Image.open(io.BytesIO(data)) as im:
            alpha = im.convert("RGBA").getchannel("A")
    except Exception:
        log.warning("bezel: could not read a border to measure its hole")
        return None
    w, h = alpha.size
    cx, cy = w // 2, h // 2

    def clear(x: int, y: int) -> bool:
        return alpha.getpixel((x, y)) < 128

    if not clear(cx, cy):
        return None
    left, right, top, bottom = cx, cx, cy, cy
    while left > 0 and clear(left - 1, cy):
        left -= 1
    while right < w - 1 and clear(right + 1, cy):
        right += 1
    while top > 0 and clear(cx, top - 1):
        top -= 1
    while bottom < h - 1 and clear(cx, bottom + 1):
        bottom += 1
    sx, sy = SCREEN_W / w, SCREEN_H / h
    x, y = round(left * sx), round(top * sy)
    ww, hh = round((right + 1) * sx) - x, round((bottom + 1) * sy) - y
    if ww < SCREEN_W // 5 or hh < SCREEN_H // 5:
        return None
    return (x, y, ww, hh)


def _same(a: Optional[tuple[int, ...]], b: Optional[tuple[int, ...]]) -> bool:
    if a is None or b is None:
        return a is b
    return all(abs(p - q) <= SAME_WINDOW for p, q in zip(a, b, strict=True))


def _small(window: Optional[tuple[int, int, int, int]]) -> bool:
    return window is not None and window[3] < FULL_HEIGHT


def _options() -> list[dict[str, Any]]:
    return [
        {"key": k, "label": label, "window": list(win) if win else None}
        for (k, label, _), win in zip(_pending, _windows, strict=True)
    ]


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
    global _pending, _windows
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
    _windows = [window_of(data) for _, _, data in _pending]
    # Until a RetroArch launch takes them as overlays, the page draws them.
    state.update(
        available=bool(_pending),
        on=bool(_pending),
        options=_options(),
        current=0,
        last=0,
        client=bool(_pending),
        ra=0,
        draw=False,
        game=None,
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
        first = _windows[0] if _windows else None
        if _small(first):
            # A small hole (a drawn console): put the game inside it.
            assert first is not None
            x, y, w, h = first
            lines += [
                f'aspect_ratio_index = "{ASPECT_CUSTOM}"',
                f'custom_viewport_x = "{x}"',
                f'custom_viewport_y = "{y}"',
                f'custom_viewport_width = "{w}"',
                f'custom_viewport_height = "{h}"',
                'video_scale_integer = "false"',
            ]
        state.update(
            available=True,
            on=True,
            options=_options(),
            current=0,
            last=0,
            client=False,
            ra=0,
            draw=False,
            # Where RetroArch draws the game; a full-height first border's hole
            # is taken as the game's place (it was made to fit it).
            game=list(first) if first else None,
        )
        log.info(
            "bezel: %d border(s) for this session%s",
            count,
            " (game fitted into the first border)" if _small(first) else "",
        )
    else:
        lines = ['input_overlay_enable = "false"']
        state.update(
            available=False,
            on=False,
            options=[],
            current=0,
            last=0,
            client=False,
            ra=0,
            draw=False,
            game=None,
        )
    with open(cfg_path, "a") as f:
        f.write("\n# rommking: game border\n" + "\n".join(lines) + "\n")


def overlay_for(target: int) -> int:
    """The RetroArch overlay to show for border `target`: itself when its hole is
    where RetroArch draws the game, otherwise Off (the page draws it)."""
    off = len(state["options"])
    if target == off:
        return off
    game = state.get("game")
    if game is None:
        return target
    win = _windows[target] if 0 <= target < len(_windows) else None
    if win is None or _same(tuple(game), win):
        return target
    return off


def steps_to(overlay: int) -> int:
    """How many OVERLAY_NEXT presses move RetroArch from its overlay to `overlay`."""
    total = len(state["options"]) + 1
    return (overlay - int(state["ra"])) % total


def moved_to(target: int, overlay: Optional[int] = None) -> None:
    off = len(state["options"])
    state["current"] = target
    state["on"] = target != off
    if target != off:
        state["last"] = target
    if overlay is not None:
        state["ra"] = overlay
        state["draw"] = target != off and overlay == off
