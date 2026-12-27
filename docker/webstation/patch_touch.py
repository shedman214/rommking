"""rommking: tell the on-screen controller which platform is running.

GET /api/session/touch returns {"platform": "<RomM platform slug>"} for the game in
the room, or {"platform": null} between games. The touch script in the Selkies frame
uses it to pick a matching layout (N64 gets sticks and triggers, Game Boy gets A/B).
Only the platform slug is returned, so it needs no token.
"""

base = "/lsiopy/lib/python3.14/site-packages/webstation_broker/"
p = base + "api.py"
s = open(p).read()
anchor = '@router.post("/api/session/crt")'
assert s.count(anchor) == 1, "crt route anchor"
s = s.replace(
    anchor,
    '''@router.get("/api/session/touch")
async def rommking_touch() -> dict[str, Any]:
    """rommking: the running game's platform, for the on-screen controller layout."""
    sess = session.SESSION
    game = (sess or {}).get("game") if (sess or {}).get("active") else None
    rom = (game or {}).get("rom") or {}
    platform = rom.get("platform")
    return {"platform": str(platform).lower() if platform else None}


''' + anchor,
    1,
)
open(p, "w").write(s)
print("touch route added")
