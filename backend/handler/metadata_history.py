"""rommking: the Metadata Manager's change history.

Every change to a game's own metadata (`manual_metadata`) is recorded as a
`rom.metadata` audit event holding the changed keys' values before and after,
so it can be listed and undone without a table of its own. An event whose
values didn't fit the audit log's size limit is stored as truncated and
can't be undone. History lasts as long as the audit log keeps events.
"""

from collections.abc import Mapping
from typing import Any, Final, Literal

from starlette.requests import HTTPConnection

from handler.audit_handler import AuditTarget, record
from models.audit_event import AuditAction
from models.rom import MEDIA_OVERRIDES_KEY, Rom

MetadataChangeSource = Literal["edit", "undo", "suggestion", "import"]

# Media folder overrides are set by uploads and scans; they aren't metadata
# the editor changes and are never part of the history.
_IGNORED_KEYS: Final = frozenset({MEDIA_OVERRIDES_KEY})


def manual_diff(
    before: Mapping[str, Any] | None, after: Mapping[str, Any] | None
) -> tuple[dict[str, Any], dict[str, Any]]:
    """The changed keys' values before and after; a key that wasn't set is None."""
    before = before or {}
    after = after or {}
    keys = sorted((set(before) | set(after)) - _IGNORED_KEYS)
    changed = [k for k in keys if _empty(before.get(k)) != _empty(after.get(k))]
    return (
        {k: _empty(before.get(k)) for k in changed},
        {k: _empty(after.get(k)) for k in changed},
    )


def _empty(value: Any) -> Any:
    # An empty list and an unset key both mean "use the provider's value".
    return None if value in (None, [], "") else value


def record_metadata_change(
    request: HTTPConnection,
    before: Mapping[str, Any] | None,
    after: Rom,
    *,
    source: MetadataChangeSource = "edit",
    undo_of: int | None = None,
) -> bool:
    """Record what a save changed in a game's own metadata; False when nothing changed."""
    old, new = manual_diff(before, after.manual_metadata)
    if not old:
        return False
    data: dict[str, Any] = {
        "fields": sorted(old),
        "before": old,
        "after": new,
        "source": source,
    }
    if undo_of is not None:
        data["undo_of"] = undo_of
    record(AuditAction.ROM_METADATA, request, AuditTarget.of_rom(after), data)
    return True
