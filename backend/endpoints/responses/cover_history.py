from datetime import datetime

from endpoints.responses.base import BaseModel


class CoverHistoryEntrySchema(BaseModel):
    """A cover an edit replaced, kept so it can be restored."""

    name: str
    """The kept file's name, which restoring it takes."""
    url: str
    """The URL to load the kept cover from."""
    saved_at: datetime
    """When the edit replaced it."""
