"""rommking: wire rommking_bezel into the broker (activate body, RetroArch launch, toggle route)."""

base = "/lsiopy/lib/python3.14/site-packages/webstation_broker/"
p = base + "api.py"
s = open(p).read()
a = "    remap: Optional[dict[str, Any]] = None"
assert s.count(a) == 1, "remap field (patch_remap.py must run first)"
s = s.replace(
    a,
    a
    + "\n    # rommking: the game's border, a PNG as base64, sent by RomM.\n    bezel: Optional[str] = None\n    # rommking: every border to choose from, [{key, label, png (base64)}].\n    bezels: Optional[list[dict[str, Any]]] = None",
)
b = "        rommking_remap.set_pending(body.remap)"
assert s.count(b) == 1, "remap set_pending anchor"
s = s.replace(
    b,
    b
    + "\n        from . import rommking_bezel\n        rommking_bezel.set_pending(body.bezel, body.bezels)",
)
anchor = '@router.post("/api/session/crt")'
assert s.count(anchor) == 1, "crt route anchor"
s = s.replace(
    anchor,
    '''@router.get("/api/session/bezel")
async def bezel_state(
    x_broker_secret: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    """rommking: whether this session has a border, and whether it is showing."""
    _check_controller_or_secret(token, x_broker_secret)
    from . import rommking_bezel
    return dict(rommking_bezel.state)


@router.get("/api/session/bezel/{index}/image")
async def bezel_image(
    index: int,
    x_broker_secret: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None),
):
    """rommking: one border's picture, for games whose emulator has no overlays."""
    _check_controller_or_secret(token, x_broker_secret)
    from fastapi import Response
    from . import rommking_bezel
    data = rommking_bezel.image(index)
    if data is None:
        raise HTTPException(status_code=404, detail="no such border")
    return Response(content=data, media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


@router.post("/api/session/bezel")
async def toggle_bezel(
    x_broker_secret: Optional[str] = Header(default=None),
    token: Optional[str] = Query(default=None),
    index: Optional[int] = Query(default=None),
) -> dict[str, Any]:
    """rommking: pick a border by index (-1 for Off), or with no index switch it off and back on.

    The borders are RetroArch overlays 0..n-1 and overlay n is empty, so this
    steps OVERLAY_NEXT round to the one asked for.
    """
    _check_controller_or_secret(token, x_broker_secret)
    from . import rommking_bezel
    st = rommking_bezel.state
    if not st.get("available"):
        raise HTTPException(status_code=400, detail="this game has no border")
    off = len(st["options"])
    if index is None:
        target = off if st["current"] != off else st.get("last", 0)
    elif index == -1 or index == off:
        target = off
    elif 0 <= index < off:
        target = index
    else:
        raise HTTPException(status_code=400, detail="no such border")
    if st.get("client"):
        # The stream page draws this border; there is nothing to tell the emulator.
        rommking_bezel.moved_to(target)
        return {"status": "ok", "bezel": st["on"], "current": st["current"], "client": True}
    # A border whose hole is not where RetroArch draws the game is drawn by the
    # page instead, with RetroArch's overlay at Off.
    overlay = rommking_bezel.overlay_for(target)
    steps = rommking_bezel.steps_to(overlay)
    with _session_operation("bezel"):
        emulator = _menu_emulator()
        write = getattr(emulator, "_write_cmd", None)
        if write is None:
            raise HTTPException(status_code=400, detail="borders are only available for RetroArch games")
        for step in range(steps):
            ok = await anyio.to_thread.run_sync(write, "OVERLAY_NEXT")
            if not ok:
                # Keep the count right for the presses that did land.
                landed = (st["ra"] + step) % (off + 1)
                rommking_bezel.moved_to(landed, landed)
                raise HTTPException(status_code=502, detail="emulator did not take the border change")
            # One command per frame is what RetroArch reads reliably.
            await anyio.sleep(0.05)
    rommking_bezel.moved_to(target, overlay)
    return {
        "status": "ok",
        "bezel": st["on"],
        "current": st["current"],
        "draw": st["draw"],
        "game": st.get("game"),
    }


''' + anchor,
)
open(p, "w").write(s)
p = base + "emulators/retroarch.py"
s = open(p).read()
c = "        rommking_remap.write_for(core)\n"
assert s.count(c) == 1, "remap launch hook (patch_remap.py must run first)"
s = s.replace(
    c,
    c
    + "        from .. import rommking_bezel\n        rommking_bezel.apply(cfg_path)\n",
)
open(p, "w").write(s)
print("bezel patched")
