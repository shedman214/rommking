"""rommking: GET /api/session/achievements (controller token or RomM's secret).

Returns the RetroArch achievement unlocks of the current launch, read from
RetroArch's log (see rommking_cheevo.py). rommking_ra turns verbose logging on
for sessions signed in to RetroAchievements so the unlock lines are written.
"""

base = "/lsiopy/lib/python3.14/site-packages/webstation_broker/"

p = base + "api.py"
s = open(p).read()
anchor = '@router.post("/api/session/pause")'
assert s.count(anchor) == 1, "pause route anchor (pause patch first)"
s = s.replace(
    anchor,
    '''@router.get("/api/session/achievements")
async def rommking_achievements(
    x_broker_secret: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    """rommking: the RetroArch achievement unlocks of the current launch."""
    _check_controller_or_secret(token, x_broker_secret)
    from . import rommking_cheevo

    return await anyio.to_thread.run_sync(rommking_cheevo.read_awards)


''' + anchor,
    1,
)
open(p, "w").write(s)

print("cheevo patched")
