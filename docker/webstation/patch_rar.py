"""rommking: unpack .rar games before RetroArch boots them (rommking_rar)."""

p = "/lsiopy/lib/python3.14/site-packages/webstation_broker/emulators/retroarch.py"
s = open(p).read()
a = "        rom_path = self._msu1_boot_path(rom_path)\n"
assert s.count(a) == 1, "msu1 anchor in launch"
s = s.replace(
    a,
    a + "        # rommking: RetroArch cannot open .rar; unpack it into the slot cache first.\n"
    "        from .. import rommking_rar\n"
    "        rom_path = rommking_rar.boot_path(self, rom_path)\n",
)
open(p, "w").write(s)
print("rar patched")
