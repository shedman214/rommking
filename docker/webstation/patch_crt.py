"""rommking: CRT look for RetroArch sessions.

* Every RetroArch launch loads the CRT preset (/usr/share/rommking-shaders/crt-rommking.glslp)
  with shaders switched OFF, so nothing changes until a player asks for it.
* Pixels are drawn hard-edged (video_smooth off), so pixel art stays crisp.
* POST /api/session/crt (controller token or RomM's secret, like /api/session/menu) sends
  RetroArch's SHADER_TOGGLE over stdin and returns whether the CRT look is now on.
"""
base = "/lsiopy/lib/python3.14/site-packages/webstation_broker/"

# --- launch: preset loaded, shaders off ---
p = base + "emulators/retroarch.py"
s = open(p).read()
a = '''            "--appendconfig",
            str(cfg_path),
            "--fullscreen",
            str(rom_path),
        ]'''
assert s.count(a) == 1, "launch anchor"
s = s.replace(a, '''            "--appendconfig",
            str(cfg_path),
            # rommking: CRT preset ready (off); POST /api/session/crt toggles it.
            "--set-shader",
            "/usr/share/rommking-shaders/crt-rommking.glslp",
            "--fullscreen",
            str(rom_path),
        ]
        self._rommking_crt = False''')
b = "        'desktop_menu_enable = \"false\"\\n'"
assert s.count(b) == 1, "cfg anchor"
s = s.replace(b, b + "\n        # rommking: the CRT preset starts switched off.\n        'video_shader_enable = \"false\"\\n'"
    "\n        # rommking: hard-edged pixels (no blur), like the game on real hardware.\n        'video_smooth = \"false\"\\n'")
c = '''    def toggle_menu(self)'''
assert s.count(c) >= 1, "method anchor"
s = s.replace(c, '''    def toggle_crt(self) -> Optional[bool]:
        """rommking: SHADER_TOGGLE; returns the new CRT state, or None if RetroArch didn't take it."""
        if not self._write_cmd("SHADER_TOGGLE"):
            return None
        self._rommking_crt = not getattr(self, "_rommking_crt", False)
        return self._rommking_crt

''' + c, 1)
open(p, "w").write(s)

# --- API route ---
p = base + "api.py"
s = open(p).read()
anchor = '@router.post("/api/session/menu")'
assert s.count(anchor) == 1, "menu route anchor"
s = s.replace(anchor, '''@router.post("/api/session/crt")
async def toggle_crt(
    x_broker_secret: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    """rommking: switch RetroArch's CRT look on or off for the running session (same access as the menu)."""
    _check_controller_or_secret(token, x_broker_secret)
    with _session_operation("crt"):
        emulator = _menu_emulator()
        toggle = getattr(emulator, "toggle_crt", None)
        if toggle is None:
            raise HTTPException(status_code=400, detail="the CRT look is only available for RetroArch games")
        state = await anyio.to_thread.run_sync(toggle)
    if state is None:
        raise HTTPException(status_code=502, detail="emulator did not take the CRT toggle")
    log.info("crt %s on %s", "on" if state else "off", emulator.display_name)
    return {"status": "ok", "crt": state}


''' + anchor)
open(p, "w").write(s)
print("crt patched")
