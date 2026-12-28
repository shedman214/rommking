"""rommking: sign the streaming emulators in to RetroAchievements as the RomM
user who pressed Play.

RomM sends the player's own RetroAchievements login (username + Connect token)
on every activate when that player linked an account in their profile. The
stock broker (v0.18.0) drops that field; this module writes it into each
emulator's own config before the launch. A player with no linked account gets
achievements switched off, so nobody's unlocks land on another account.
"""

import logging
import os
import re
from pathlib import Path

log = logging.getLogger("webstation_broker.rommking_ra")

_CONFIG = Path(
    os.environ.get("XDG_CONFIG_HOME")
    or Path(os.environ.get("HOME", "/config")) / ".config"
)
RETROARCH_CFG = _CONFIG / "retroarch" / "retroarch.cfg"
PCSX2_INI = _CONFIG / "PCSX2" / "inis" / "PCSX2.ini"
DOLPHIN_INI = _CONFIG / "dolphin-emu" / "RetroAchievements.ini"
_SAFE = re.compile(r"^[A-Za-z0-9_.-]{1,128}$")


def _login(raw):
    if not isinstance(raw, dict):
        return None
    user, token = str(raw.get("username") or ""), str(raw.get("token") or "")
    if not (_SAFE.match(user) and _SAFE.match(token)):
        if raw:
            log.warning("rommking_ra: ignoring a malformed RetroAchievements login")
        return None
    # Softcore unless RomM explicitly asks for Hardcore (the player's choice).
    return user, token, raw.get("hardcore") is True


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text)
    os.chmod(tmp, 0o600)
    tmp.replace(path)


def _retroarch(login) -> None:
    want = {
        "cheevos_enable": "true" if login else "false",
        "cheevos_username": login[0] if login else "",
        "cheevos_token": login[1] if login else "",
        "cheevos_password": "",
        "cheevos_hardcore_mode_enable": "true" if login and login[2] else "false",
        "cheevos_verbose_enable": "true",
        "cheevos_richpresence_enable": "true",
        "cheevos_badges_enable": "true",
        # rommking: unlock lines in the log, for the room's unlock sound.
        "log_verbosity": "true" if login else "false",
    }
    text = RETROARCH_CFG.read_text() if RETROARCH_CFG.exists() else ""
    for key, value in want.items():
        line = f'{key} = "{value}"'
        pattern = re.compile(rf"^{re.escape(key)}\s*=.*$", re.M)
        text = (
            pattern.sub(lambda _m, line=line: line, text)
            if pattern.search(text)
            else text.rstrip("\n") + "\n" + line + "\n"
        )
    _write(RETROARCH_CFG, text)


def _ini_section(path: Path, section: str, body: str) -> None:
    text = path.read_text() if path.exists() else ""
    text = re.sub(rf"\n?\[{re.escape(section)}\][^\[]*", "\n", text).rstrip("\n")
    text = (text + "\n\n" if text else "") + f"[{section}]\n{body}"
    _write(path, text)


def _pcsx2(login) -> None:
    if not PCSX2_INI.exists():
        # The broker seeds PCSX2.ini on a PCSX2 launch; start one it can patch.
        _write(PCSX2_INI, "[UI]\nSettingsVersion = 1\n")
    hardcore = "true" if login and login[2] else "false"
    body = (
        f"Enabled = {'true' if login else 'false'}\nChallengeMode = {hardcore}\nEncoreMode = false\n"
        "SpectatorMode = false\nUnofficialTestMode = false\nNotifications = true\n"
        "LeaderboardNotifications = true\nSoundEffects = true\nOverlays = true\n"
        f"Username = {login[0] if login else ''}\nToken = {login[1] if login else ''}\n"
    )
    _ini_section(PCSX2_INI, "Achievements", body)


def _dolphin(login) -> None:
    hardcore = "True" if login and login[2] else "False"
    body = (
        f"Enabled = {'True' if login else 'False'}\nHardcoreEnabled = {hardcore}\nUnofficialEnabled = False\n"
        "EncoreEnabled = False\nSpectatorEnabled = False\nDiscordPresenceEnabled = False\n"
        "ProgressEnabled = True\nBadgesEnabled = True\n"
        f"Username = {login[0] if login else ''}\nApiToken = {login[1] if login else ''}\n"
    )
    _write(DOLPHIN_INI, f"[Achievements]\n{body}")


def apply(raw) -> None:
    """Point RetroArch, PCSX2 and Dolphin at this player's account (or switch achievements off)."""
    login = _login(raw)
    try:
        from . import rommking_cheevo

        rommking_cheevo.trim_log()
    except Exception as exc:  # never fail a launch over the log
        log.warning("rommking_ra: could not trim the RetroArch log: %s", exc)
    for name, fn in (
        ("retroarch", _retroarch),
        ("pcsx2", _pcsx2),
        ("dolphin", _dolphin),
    ):
        try:
            fn(login)
        except Exception as exc:  # never fail a launch over achievements
            log.warning("rommking_ra: could not set the %s login: %s", name, exc)
    log.info(
        "rommking_ra: achievements %s for this session",
        (
            f"on as {login[0]} ({'hardcore' if login[2] else 'softcore'})"
            if login
            else "off (no linked account)"
        ),
    )
