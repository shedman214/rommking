"""rommking: metadata-source credentials saved from Settings > Metadata sources.

A saved value takes precedence over the environment variable of the same name;
clearing it falls back to the environment again. Values are kept in a JSON file
(mode 600) in the config folder and are never sent back to the browser, except
the two non-secret account names.

Every process (API workers, RQ work horses) picks a change up through
refresh_if_changed(), which re-binds the module globals that hold these
settings. Modules read them as `from config import X`, so the binding in each
importing module is updated as well as the one in config.
"""

import json
import os
import sys
import threading
from typing import Final

SOURCES: Final[dict[str, tuple[str, ...]]] = {
    "igdb": ("IGDB_CLIENT_ID", "IGDB_CLIENT_SECRET"),
    "ss": (
        "SCREENSCRAPER_USER",
        "SCREENSCRAPER_PASSWORD",
        "SCREENSCRAPER_DEV_ID",
        "SCREENSCRAPER_DEV_PASSWORD",
    ),
    "moby": ("MOBYGAMES_API_KEY",),
    "ra": ("RETROACHIEVEMENTS_API_KEY",),
    "sgdb": ("STEAMGRIDDB_API_KEY",),
    "demozoo": ("DEMOZOO_API_KEY",),
}
KEYS: Final[frozenset[str]] = frozenset(k for keys in SOURCES.values() for k in keys)
# Account names, not secrets: shown back so the admin can see which is in use.
PLAIN_KEYS: Final[frozenset[str]] = frozenset({"SCREENSCRAPER_USER"})

_lock = threading.Lock()


def store_path() -> str:
    base = os.environ.get("ROMM_BASE_PATH") or "/romm"
    return os.path.join(base, "config", ".rommking-credentials.json")


def env_value(key: str) -> str | None:
    value = (os.environ.get(key) or "").strip()
    return value or None


def load_saved() -> dict[str, str]:
    try:
        with open(store_path(), encoding="utf-8") as f:
            data = json.load(f)
    except OSError, ValueError:
        return {}
    if not isinstance(data, dict):
        return {}
    return {
        k: v.strip()
        for k, v in data.items()
        if k in KEYS and isinstance(v, str) and v.strip()
    }


def effective(key: str, saved: dict[str, str] | None = None) -> str | None:
    """The value in use: the saved one, or otherwise the environment's."""
    if saved is None:
        saved = load_saved()
    return saved.get(key) or env_value(key)


def _stamp() -> tuple[int, int, int] | None:
    try:
        st = os.stat(store_path())
    except OSError:
        return None
    # Each save replaces the file, so the inode changes even within one mtime tick.
    return (st.st_ino, st.st_mtime_ns, st.st_size)


_applied_stamp: tuple[int, int, int] | None = _stamp()


def refresh_if_changed() -> bool:
    """Apply the saved values to every loaded module if the file changed.

    Costs one stat() when nothing changed, so it can run on every request.
    """
    global _applied_stamp
    stamp = _stamp()
    if stamp == _applied_stamp:
        return False
    with _lock:
        if stamp == _applied_stamp:
            return False
        _applied_stamp = stamp
        saved = load_saved()
        values = {key: effective(key, saved) for key in KEYS}
        for module in list(sys.modules.values()):
            namespace = getattr(module, "__dict__", None)
            if not isinstance(namespace, dict):
                continue
            for key, value in values.items():
                current = namespace.get(key, ...)
                if current is None or isinstance(current, str):
                    namespace[key] = value
    return True


def save(updates: dict[str, str | None]) -> None:
    """Set (non-empty) or clear (empty / None) saved values, then apply them."""
    unknown = set(updates) - KEYS
    if unknown:
        raise KeyError(", ".join(sorted(unknown)))
    with _lock:
        saved = load_saved()
        for key, value in updates.items():
            value = (value or "").strip()
            if value:
                saved[key] = value
            else:
                saved.pop(key, None)
        path = store_path()
        tmp = f"{path}.tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(saved, f)
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)
    refresh_if_changed()
