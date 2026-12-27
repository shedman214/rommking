"""rommking: wire rommking_screens into the RetroArch launch (one-screen DS copies)."""

p = "/lsiopy/lib/python3.14/site-packages/webstation_broker/emulators/retroarch.py"
s = open(p).read()
a = "        _pin_core_options(info)\n        self._resume_settle"
assert s.count(a) == 1, "pin anchor in launch"
s = s.replace(
    a,
    "        from .. import rommking_screens\n"
    "        info = rommking_screens.adjust(info, rom_path, _read_core_options)\n"
    "        _pin_core_options(info)\n        self._resume_settle",
)
open(p, "w").write(s)
print("screens patched")
