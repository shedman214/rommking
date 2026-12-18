# rommking: run Azahar as a New 3DS (extra RAM/CPU), which "ExtendMem"
# homebrew such as Pokemon Swallow needs. Old-3DS games run fine on it too.
p = "/lsiopy/lib/python3.14/site-packages/webstation_broker/emulators/azahar.py"
s = open(p).read()
old = '''        "enable_discord_presence": "false",
    },
}'''
new = '''        "enable_discord_presence": "false",
    },
    "System": {
        "is_new_3ds\\\\default": "false",
        "is_new_3ds": "true",
    },
}'''
assert old in s, "anchor not found"
open(p, "w").write(s.replace(old, new, 1))
