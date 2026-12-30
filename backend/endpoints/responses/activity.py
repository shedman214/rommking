from .base import BaseModel


class ActivityEntrySchema(BaseModel):
    user_id: int
    username: str
    avatar_path: str
    rom_id: int
    rom_name: str
    rom_cover_path: str = ""
    screenshot_path: str = ""
    platform_slug: str
    platform_name: str
    device_id: str
    device_type: str
    started_at: str


class PresenceAchievementsSchema(BaseModel):
    """rommking: the player's RetroAchievements progress in the game."""

    earned: int
    earned_hardcore: int
    total: int


class PresenceSchema(BaseModel):
    """rommking: what the caller is playing right now, for Discord Rich Presence.

    Only ever the caller's own session. `playing` is false when nothing runs."""

    playing: bool
    rom_id: int | None = None
    rom_name: str = ""
    platform_name: str = ""
    platform_slug: str = ""
    started_at: str = ""
    """When this session started (ISO 8601)."""
    streaming: bool = False
    """True when the game streams from the server, false when it runs on the device."""
    game_icon_url: str = ""
    """The game's public RetroAchievements icon, or empty when it has none."""
    achievements: PresenceAchievementsSchema | None = None


class ActivityClearSchema(BaseModel):
    user_id: int
    device_id: str
    rom_id: int
