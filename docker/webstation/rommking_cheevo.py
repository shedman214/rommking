"""rommking: RetroArch achievement unlocks for the stream room.

RetroArch (with log_verbosity on) writes "Awarding achievement <id>: <title>"
to its log the moment an achievement triggers. The room page asks for the
unlocks of the current launch every couple of seconds, so RomM can play the
player's unlock sound right away, with no extra RetroAchievements requests.
"""

import re

from .emulators.retroarch import RA_LOG_PATH

TAIL_BYTES = 512 * 1024
TRIM_OVER_BYTES = 8 * 1024 * 1024
KEEP_BYTES = 1024 * 1024
_LAUNCH = re.compile(rb"^=== (.+?) launch \(", re.M)
_AWARD = re.compile(rb"Awarding achievement (\d+): ([^\r\n]*)")


def parse(blob: bytes) -> dict:
    """The unlocks logged since the last launch marker in `blob`."""
    launches = list(_LAUNCH.finditer(blob))
    launch = ""
    if launches:
        last = launches[-1]
        launch = last.group(1).decode("utf-8", "replace")
        blob = blob[last.end():]
    awards = [
        {"id": int(m.group(1)), "title": m.group(2).decode("utf-8", "replace").strip()[:200]}
        for m in _AWARD.finditer(blob)
    ]
    return {"launch": launch, "awards": awards}


def read_awards(path=RA_LOG_PATH) -> dict:
    try:
        with open(path, "rb") as fh:
            fh.seek(0, 2)
            size = fh.tell()
            fh.seek(max(0, size - TAIL_BYTES))
            blob = fh.read()
    except OSError:
        return {"launch": "", "awards": []}
    return parse(blob)


def trim_log(path=RA_LOG_PATH) -> None:
    """Verbose logging makes the log grow; keep only its tail once it gets big."""
    try:
        if path.stat().st_size <= TRIM_OVER_BYTES:
            return
        with open(path, "rb") as fh:
            fh.seek(-KEEP_BYTES, 2)
            tail = fh.read()
        with open(path, "wb") as fh:
            fh.write(tail)
    except OSError:
        pass
