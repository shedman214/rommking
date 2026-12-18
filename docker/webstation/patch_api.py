import re, sys
p = "/lsiopy/lib/python3.14/site-packages/webstation_broker/api.py"
s = open(p).read()
a = '''    session_id: Optional[str] = None
    user: Optional[dict[str, Any]] = None
    multiplayer: bool = False'''
assert s.count(a) == 1, "ActivateIn anchor"
s = s.replace(a, a.replace("    multiplayer: bool = False", "    multiplayer: bool = False\n    # rommking: the player's own RetroAchievements login, sent by RomM.\n    retroachievements: Optional[dict[str, Any]] = None"))
b = '''    with _session_operation("activate"):
        return await _start_session(body, request)'''
assert s.count(b) == 1, "activate anchor"
s = s.replace(b, '''    with _session_operation("activate"):
        # rommking: sign the emulators in as this player before the launch.
        from . import rommking_ra
        rommking_ra.apply(body.retroachievements)
        return await _start_session(body, request)''')
open(p, "w").write(s)
print("api.py patched")
