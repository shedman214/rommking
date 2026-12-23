"""rommking: wire rommking_bezel into the broker (activate body, RetroArch launch, toggle route)."""
base = "/lsiopy/lib/python3.14/site-packages/webstation_broker/"
p = base + "api.py"
s = open(p).read()
a = "    remap: Optional[dict[str, Any]] = None"
assert s.count(a) == 1, "remap field (patch_remap.py must run first)"
s = s.replace(a, a + "\n    # rommking: the game's border, a PNG as base64, sent by RomM.\n    bezel: Optional[str] = None")
b = "        rommking_remap.set_pending(body.remap)"
assert s.count(b) == 1, "remap set_pending anchor"
s = s.replace(b, b + "\n        from . import rommking_bezel\n        rommking_bezel.set_pending(body.bezel)")
anchor = '@router.post("/api/session/crt")'
assert s.count(anchor) == 1, "crt route anchor"
s = s.replace(anchor, '''@router.get("/api/session/bezel")
async def bezel_state(
    x_broker_secret: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    """rommking: whether this session has a border, and whether it is showing."""
    _check_controller_or_secret(token, x_broker_secret)
    from . import rommking_bezel
    return dict(rommking_bezel.state)


@router.post("/api/session/bezel")
async def toggle_bezel(
    x_broker_secret: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    """rommking: show or hide the game's border (RetroArch OVERLAY_NEXT between border and empty)."""
    _check_controller_or_secret(token, x_broker_secret)
    from . import rommking_bezel
    if not rommking_bezel.state.get("available"):
        raise HTTPException(status_code=400, detail="this game has no border")
    with _session_operation("bezel"):
        emulator = _menu_emulator()
        write = getattr(emulator, "_write_cmd", None)
        if write is None:
            raise HTTPException(status_code=400, detail="borders are only available for RetroArch games")
        ok = await anyio.to_thread.run_sync(write, "OVERLAY_NEXT")
    if not ok:
        raise HTTPException(status_code=502, detail="emulator did not take the border toggle")
    rommking_bezel.state["on"] = not rommking_bezel.state.get("on")
    return {"status": "ok", "bezel": rommking_bezel.state["on"]}


''' + anchor)
open(p, "w").write(s)
p = base + "emulators/retroarch.py"
s = open(p).read()
c = "        rommking_remap.write_for(core)\n"
assert s.count(c) == 1, "remap launch hook (patch_remap.py must run first)"
s = s.replace(c, c + "        from .. import rommking_bezel\n        rommking_bezel.apply(cfg_path)\n")
open(p, "w").write(s)
print("bezel patched")
