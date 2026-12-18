# RomKing streaming image (romm-webstation patches)

Built on `ghcr.io/romm-streaming/romm-webstation:v0.18.0` and tagged locally as
`kingtower/romm-webstation:v0.18.0-ra-touch`:

- `rommking_ra.py` + `patch_api.py`: per-user RetroAchievements login for RetroArch, PCSX2 and Dolphin.
- `patch_azahar.py`: Azahar always boots as a New 3DS.
- `touch_gamepad.js`: on phones/tablets the on-screen controller turns on by itself and stays on; "Size: S/M/L" and "Buttons: always / auto-hide" pills; the floating keyboard button is hidden.
- `room_touch.css`: on phones/tablets the solo-mode room tools move to the top edge and no longer catch taps over the controller.

Build: `docker build -t kingtower/romm-webstation:v0.18.0-ra-touch docker/webstation`
