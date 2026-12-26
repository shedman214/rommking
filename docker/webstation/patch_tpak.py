"""rommking: wire rommking_tpak into the broker (activate body, RetroArch launch)."""

base = "/lsiopy/lib/python3.14/site-packages/webstation_broker/"
p = base + "api.py"
s = open(p).read()
a = "    bezel: Optional[str] = None"
assert s.count(a) == 1, "bezel field (patch_bezel.py must run first)"
s = s.replace(
    a,
    a
    + "\n    # rommking: Pokemon Stadium Transfer Pak cartridge + save, sent by RomM.\n    transferpak: Optional[dict[str, Any]] = None",
)
b = "        rommking_bezel.set_pending(body.bezel, body.bezels)"
assert s.count(b) == 1, "bezel set_pending anchor"
s = s.replace(
    b,
    b
    + "\n        from . import rommking_tpak\n        rommking_tpak.set_pending(body.transferpak)",
)
open(p, "w").write(s)
p = base + "emulators/retroarch.py"
s = open(p).read()
c = "        rom_path = self._msu1_boot_path(rom_path)\n"
assert s.count(c) == 1, "msu1 boot path anchor"
s = s.replace(
    c,
    c
    + "        # rommking: Transfer Pak cartridge beside a staged copy of the N64 ROM.\n        from .. import rommking_tpak\n        rom_path = rommking_tpak.stage(rom_path, core)\n",
)
open(p, "w").write(s)
print("transfer pak patched")
