"""rommking: wire rommking_remap into the broker (activate body + RetroArch launch)."""
base = "/lsiopy/lib/python3.14/site-packages/webstation_broker/"
p = base + "api.py"
s = open(p).read()
a = "    retroachievements: Optional[dict[str, Any]] = None"
assert s.count(a) == 1, "ActivateIn RA field (patch_api.py must run first)"
s = s.replace(a, a + "\n    # rommking: the player's button layout (RetroPad names), sent by RomM.\n    remap: Optional[dict[str, Any]] = None")
b = "        rommking_ra.apply(body.retroachievements)"
assert s.count(b) == 1, "RA apply anchor"
s = s.replace(b, b + "\n        from . import rommking_remap\n        rommking_remap.set_pending(body.remap)")
open(p, "w").write(s)
p = base + "emulators/retroarch.py"
s = open(p).read()
c = "        cmd = [\n            binary,\n            \"-L\",\n            str(core),"
assert s.count(c) == 1, "launch cmd anchor"
s = s.replace(c, "        # rommking: this player's button layout as the core remap (or cleared).\n        from .. import rommking_remap\n        rommking_remap.write_for(core)\n" + c)
open(p, "w").write(s)
# RetroArch would save the remap back on exit (dropping our layout's header); streamed sessions never should.
b2 = "        'desktop_menu_enable = \"false\"\\n'"
assert s.count(b2) == 1, "broker cfg anchor"
s = s.replace(b2, b2 + "\n        'remap_save_on_exit = \"false\"\\n'")
open(p, "w").write(s)
print("remap patched")
