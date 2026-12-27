"""rommking: one-screen DS copies show only the top screen.

A DS game converted with 1Screen Convert keeps its menus and battles on the top
screen, and its file name carries "(1 Screen)". For such a launch, melonDS DS is
told to show the top screen only. The options file is shared by every DS game,
so the next ordinary DS launch puts the layout back to the core's defaults, but
only when the values are still the ones set here: a layout the player picked
from RetroArch's own menu is left alone.

DS borders are drawn around both screens, so their window would crop the single
wide picture: a one-screen launch drops them.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Callable, Mapping

MARKER = "(1 Screen)"
TOP_ONLY = {"melonds_number_of_screen_layouts": "1", "melonds_screen_layout1": "top"}
DEFAULTS = {
    "melonds_number_of_screen_layouts": "2",
    "melonds_screen_layout1": "top-bottom",
}


def is_one_screen(rom_path: Path | str) -> bool:
    return MARKER.lower() in Path(rom_path).name.lower()


def adjust(
    info: Mapping[str, Any],
    rom_path: Path | str,
    read_options: Callable[[], dict[str, str]],
) -> Mapping[str, Any]:
    """Return the launch profile with the screen-layout pins this launch needs."""
    if info.get("core") != "melondsds":
        return info
    if is_one_screen(rom_path):
        pins = TOP_ONLY
        _drop_borders()
    elif all(read_options().get(k) == v for k, v in TOP_ONLY.items()):
        pins = DEFAULTS
    else:
        return info
    out = dict(info)
    out["core_options"] = {**info.get("core_options", {}), **pins}
    return out


def _drop_borders() -> None:
    try:
        from . import rommking_bezel  # type: ignore[attr-defined]
    except ImportError:
        return
    rommking_bezel.set_pending(None, None)
