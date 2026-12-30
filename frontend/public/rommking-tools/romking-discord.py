#!/usr/bin/env python3
"""RomKing Discord status (Rich Presence) for Mac, Linux and Windows.

Shows what you play on RomKing in your Discord status, through the Discord app
running on this computer (its official local Rich Presence connection). It
never asks for your Discord login or token, and it only reads your own
"now playing" from RomKing.

Needs Python 3.9 or newer and the Discord desktop app. Nothing to install.

  python3 romking-discord.py --server https://romking.example --token rmm_...

Options (or put the same keys in romking-discord.json next to this file):
  --server URL        your RomKing address
  --token TOKEN       a RomKing client token with only the "roms.user.read" scope
  --app-id ID         the Discord application ID your RomKing admin gave you
  --hide-game         show "Playing on RomKing" instead of the game's name
  --hide-achievements do not show your RetroAchievements progress
Stop it with Ctrl+C; your Discord status clears.
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import struct
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime
from pathlib import Path

# Filled in by your RomKing admin when they set this up; --app-id wins.
DEFAULT_APP_ID = ""
POLL_SECONDS = 15


def load_options() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="RomKing Discord status")
    parser.add_argument("--server")
    parser.add_argument("--token")
    parser.add_argument("--app-id")
    parser.add_argument("--hide-game", action="store_true", default=None)
    parser.add_argument("--hide-achievements", action="store_true", default=None)
    args = parser.parse_args()
    config = Path(__file__).with_name("romking-discord.json")
    saved = json.loads(config.read_text()) if config.exists() else {}
    for key in ("server", "token", "app_id", "hide_game", "hide_achievements"):
        if getattr(args, key) is None:
            setattr(args, key, saved.get(key.replace("_", "-"), saved.get(key)))
    args.app_id = args.app_id or DEFAULT_APP_ID
    missing = [n for n in ("server", "token", "app_id") if not getattr(args, n)]
    if missing:
        parser.error("missing " + ", ".join("--" + m.replace("_", "-") for m in missing))
    args.server = args.server.rstrip("/")
    return args


class Discord:
    """The Discord app's local Rich Presence connection (IPC)."""

    def __init__(self, app_id: str):
        self.app_id = app_id
        self.conn = None

    def _paths(self):
        if sys.platform == "win32":
            return [rf"\\.\pipe\discord-ipc-{i}" for i in range(10)]
        base = [os.environ.get(v) for v in ("XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP")]
        roots = [b for b in base if b] + ["/tmp"]
        subs = ["", "app/com.discordapp.Discord/", "snap.discord/"]
        return [f"{r.rstrip('/')}/{s}discord-ipc-{i}" for r in roots for s in subs for i in range(10)]

    def connect(self) -> bool:
        for path in self._paths():
            try:
                if sys.platform == "win32":
                    conn = open(path, "r+b", buffering=0)  # noqa: SIM115
                else:
                    if not os.path.exists(path):
                        continue
                    conn = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
                    conn.connect(path)
                self.conn = conn
                self._send(0, {"v": 1, "client_id": self.app_id})
                self._recv()
                return True
            except OSError:
                continue
        self.conn = None
        return False

    def _write(self, data: bytes) -> None:
        if sys.platform == "win32":
            self.conn.write(data)
        else:
            self.conn.sendall(data)

    def _read(self, n: int) -> bytes:
        out = b""
        while len(out) < n:
            chunk = self.conn.read(n - len(out)) if sys.platform == "win32" else self.conn.recv(n - len(out))
            if not chunk:
                raise OSError("Discord closed the connection")
            out += chunk
        return out

    def _send(self, op: int, payload: dict) -> None:
        body = json.dumps(payload).encode()
        self._write(struct.pack("<II", op, len(body)) + body)

    def _recv(self) -> dict:
        op, length = struct.unpack("<II", self._read(8))
        return json.loads(self._read(length) or b"{}")

    def set_activity(self, activity: dict | None) -> None:
        self._send(1, {
            "cmd": "SET_ACTIVITY",
            "args": {"pid": os.getpid(), "activity": activity},
            "nonce": str(uuid.uuid4()),
        })
        self._recv()

    def close(self) -> None:
        try:
            if self.conn:
                self.conn.close()
        finally:
            self.conn = None


def presence(args: argparse.Namespace) -> dict:
    req = urllib.request.Request(
        f"{args.server}/api/activity/me/presence",
        headers={"Authorization": f"Bearer {args.token}", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=10) as resp:  # noqa: S310 (your own server)
        return json.load(resp)


def activity_for(p: dict, args: argparse.Namespace) -> dict | None:
    if not p.get("playing"):
        return None
    details = "Playing on RomKing" if args.hide_game else (p.get("rom_name") or "A game")[:128]
    state = "" if args.hide_game else (p.get("platform_name") or "")
    ach = p.get("achievements")
    if ach and not args.hide_achievements and not args.hide_game:
        state = f"{state} · 🏆 {ach['earned']}/{ach['total']}".strip(" ·")
    activity: dict = {"details": details, "assets": {"large_text": "RomKing"}}
    if state:
        activity["state"] = state[:128]
    try:
        start = datetime.fromisoformat(p["started_at"].replace("Z", "+00:00"))
        activity["timestamps"] = {"start": int(start.timestamp())}
    except (KeyError, ValueError):
        pass
    icon = p.get("game_icon_url") or ""
    if icon and not args.hide_game:
        activity["assets"]["large_image"] = icon
        activity["assets"]["small_image"] = "romking"
        activity["assets"]["small_text"] = "RomKing"
    else:
        activity["assets"]["large_image"] = "romking"
    return activity


def main() -> None:
    args = load_options()
    discord = Discord(args.app_id)
    last = "unset"
    print("RomKing Discord status is running. Press Ctrl+C to stop.")
    try:
        while True:
            if discord.conn is None and not discord.connect():
                last = "unset"
                time.sleep(POLL_SECONDS)
                continue
            try:
                wanted = activity_for(presence(args), args)
            except urllib.error.HTTPError as e:
                if e.code in (401, 403):
                    sys.exit("RomKing refused the token. Make a new one with the roms.user.read scope.")
                wanted = None
            except (urllib.error.URLError, TimeoutError, ValueError):
                time.sleep(POLL_SECONDS)
                continue
            key = json.dumps(wanted, sort_keys=True)
            if key != last:
                try:
                    discord.set_activity(wanted)
                    last = key
                except OSError:
                    discord.close()
            time.sleep(POLL_SECONDS)
    except KeyboardInterrupt:
        try:
            if discord.conn:
                discord.set_activity(None)
        except OSError:
            pass
        discord.close()


if __name__ == "__main__":
    main()
