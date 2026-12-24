"""rommking: pause/resume for RetroArch sessions.

POST /api/session/pause {"paused": true|false} (controller token or RomM's secret, like
/api/session/menu) sends RetroArch's PAUSE_TOGGLE over stdin only when the state has to
change, so pressing it twice never flips the game the wrong way. RomM pauses while a
player looks at their achievements and resumes when they close the panel.
"""

base = "/lsiopy/lib/python3.14/site-packages/webstation_broker/"

p = base + "emulators/retroarch.py"
s = open(p).read()
a = "        self._rommking_crt = False"
assert s.count(a) == 1, "launch anchor (crt patch first)"
s = s.replace(a, a + "\n        self._rommking_paused = False", 1)
c = "    def toggle_crt(self)"
assert s.count(c) == 1, "method anchor"
s = s.replace(
    c,
    '''    def set_paused(self, paused: bool) -> Optional[bool]:
        """rommking: pause or resume; returns the new state, or None if RetroArch didn't take it."""
        current = getattr(self, "_rommking_paused", False)
        if paused == current:
            return current
        if not self._write_cmd("PAUSE_TOGGLE"):
            return None
        self._rommking_paused = paused
        return paused

''' + c,
    1,
)
open(p, "w").write(s)

p = base + "api.py"
s = open(p).read()
anchor = '@router.post("/api/session/crt")'
assert s.count(anchor) == 1, "crt route anchor"
s = s.replace(
    anchor,
    '''class RommkingPauseIn(BaseModel):
    paused: bool


@router.post("/api/session/pause")
async def set_pause(
    body: RommkingPauseIn,
    x_broker_secret: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    """rommking: pause or resume the running RetroArch game (same access as the menu)."""
    _check_controller_or_secret(token, x_broker_secret)
    with _session_operation("pause"):
        emulator = _menu_emulator()
        setter = getattr(emulator, "set_paused", None)
        if setter is None:
            raise HTTPException(status_code=400, detail="pausing is only available for RetroArch games")
        state = await anyio.to_thread.run_sync(setter, body.paused)
    if state is None:
        raise HTTPException(status_code=502, detail="emulator did not take the pause")
    log.info("pause %s on %s", "on" if state else "off", emulator.display_name)
    return {"status": "ok", "paused": state}


''' + anchor,
    1,
)
open(p, "w").write(s)
print("pause patched")
