# rommking: stock romm-webstation + per-user RetroAchievements login for
# RetroArch, PCSX2 and Dolphin (until upstream romm-broker ships PR #173).
FROM ghcr.io/romm-streaming/romm-webstation:v0.18.0
COPY rommking_ra.py /lsiopy/lib/python3.14/site-packages/webstation_broker/rommking_ra.py
COPY patch_api.py /tmp/patch_api.py
RUN /lsiopy/bin/python3 /tmp/patch_api.py && rm /tmp/patch_api.py \
 && /lsiopy/bin/python3 -c "import webstation_broker.api, webstation_broker.rommking_ra; print('import ok')"
# rommking: auto-show the touch controller on phones/tablets.
COPY touch_gamepad.js /usr/share/selkies/web/rommking-touch-gamepad.js
RUN sed -i 's#</body>#<script src="rommking-touch-gamepad.js?v=rk12portrait"></script></body>#' /usr/share/selkies/web/index.html \
 && grep -q rommking-touch-gamepad /usr/share/selkies/web/index.html
ENV SELKIES_WEB_BUNDLE=/usr/share/selkies/web
# rommking: Azahar always boots as a New 3DS.
COPY patch_azahar.py /tmp/patch_azahar.py
RUN /lsiopy/bin/python3 /tmp/patch_azahar.py && rm /tmp/patch_azahar.py \
 && /lsiopy/bin/python3 -c "from webstation_broker.emulators import azahar as a; print(a._CONFIG_PATCHES['System'])"
# rommking: keep the solo-mode room tools off the touch controller on phones/tablets.
COPY room_touch.css /usr/share/webstation-broker/www/rommking-room-touch.css
RUN sed -i 's#</head>#<link rel="stylesheet" href="rommking-room-touch.css?v=1"></head>#' /usr/share/webstation-broker/www/index.html \
 && grep -q rommking-room-touch /usr/share/webstation-broker/www/index.html
# rommking: CRT look for RetroArch games — preset loaded off at launch, CRT button in the room.
COPY shaders/crt-rommking.glsl shaders/crt-rommking.glslp /usr/share/rommking-shaders/
COPY patch_crt.py /tmp/patch_crt.py
RUN /lsiopy/bin/python3 /tmp/patch_crt.py && rm /tmp/patch_crt.py \
 && /lsiopy/bin/python3 -c "import webstation_broker.api as a; assert any(getattr(r,'path','')=='/api/session/crt' for r in a.router.routes); print('crt route ok')"
COPY rommking-crt.js /usr/share/webstation-broker/www/rommking-crt.js
RUN sed -i 's#</body>#<script src="rommking-crt.js?v=11"></script></body>#' /usr/share/webstation-broker/www/index.html \
 && grep -q rommking-crt /usr/share/webstation-broker/www/index.html
# rommking: per-player button layouts (RomM sends them; written as the core remap for the session).
COPY rommking_remap.py /lsiopy/lib/python3.14/site-packages/webstation_broker/rommking_remap.py
COPY patch_remap.py /tmp/patch_remap.py
RUN /lsiopy/bin/python3 /tmp/patch_remap.py && rm /tmp/patch_remap.py \
 && /lsiopy/bin/python3 -c "import webstation_broker.api as a, webstation_broker.rommking_remap as r; assert 'remap' in a.ActivateIn.model_fields; print('remap ok')"
# rommking: the game's border (bezel) as a RetroArch overlay; Border button in the room.
COPY rommking_bezel.py /lsiopy/lib/python3.14/site-packages/webstation_broker/rommking_bezel.py
COPY patch_bezel.py /tmp/patch_bezel.py
RUN /lsiopy/bin/python3 /tmp/patch_bezel.py && rm /tmp/patch_bezel.py \
 && /lsiopy/bin/python3 -c "import webstation_broker.api as a, webstation_broker.rommking_bezel as b; assert 'bezel' in a.ActivateIn.model_fields; assert 'bezels' in a.ActivateIn.model_fields; assert any(getattr(r,'path','')=='/api/session/bezel' for r in a.router.routes); print('bezel ok')"
# rommking: pause/resume for RetroArch (RomM pauses while the achievements panel is open).
COPY patch_pause.py /tmp/patch_pause.py
RUN /lsiopy/bin/python3 /tmp/patch_pause.py && rm /tmp/patch_pause.py \
 && /lsiopy/bin/python3 -c "import webstation_broker.api as a; assert any(getattr(r,'path','')=='/api/session/pause' for r in a.router.routes); print('pause ok')"
# rommking: achievement unlocks from RetroArch's log, for RomKing's unlock sound.
COPY rommking_cheevo.py /lsiopy/lib/python3.14/site-packages/webstation_broker/rommking_cheevo.py
COPY patch_cheevo.py /tmp/patch_cheevo.py
RUN /lsiopy/bin/python3 /tmp/patch_cheevo.py && rm /tmp/patch_cheevo.py \
 && /lsiopy/bin/python3 -c "import webstation_broker.api as a, webstation_broker.rommking_cheevo as c; assert any(getattr(r,'path','')=='/api/session/achievements' for r in a.router.routes); assert c.parse(b'=== x launch (r) ===\\n[INFO] [RCHEEVOS] Awarding achievement 7: Hi\\n')['awards'] == [{'id': 7, 'title': 'Hi'}]; print('cheevo ok')"
# rommking: N64 Transfer Pak for Pokemon Stadium 1/2 (cartridge + save sent by RomM).
COPY rommking_tpak.py /lsiopy/lib/python3.14/site-packages/webstation_broker/rommking_tpak.py
COPY patch_tpak.py /tmp/patch_tpak.py
RUN /lsiopy/bin/python3 /tmp/patch_tpak.py && rm /tmp/patch_tpak.py \
 && /lsiopy/bin/python3 -c "import webstation_broker.api as a, webstation_broker.rommking_tpak as t; assert 'transferpak' in a.ActivateIn.model_fields; print('tpak ok')"
# rommking: DS copies made with 1Screen Convert ("(1 Screen)" in the name) show the top screen only.
COPY rommking_screens.py /lsiopy/lib/python3.14/site-packages/webstation_broker/rommking_screens.py
COPY patch_screens.py /tmp/patch_screens.py
RUN /lsiopy/bin/python3 /tmp/patch_screens.py && rm /tmp/patch_screens.py \
 && /lsiopy/bin/python3 -c "import inspect, webstation_broker.emulators.retroarch as r, webstation_broker.rommking_screens as m, webstation_broker.rommking_bezel as b; assert 'rommking_screens.adjust' in inspect.getsource(r); assert m.is_one_screen('x (1 Screen).nds'); b.state.update(available=True); m._drop_borders(); assert not b.state['available']; print('screens ok')"
COPY patch_touch.py /tmp/patch_touch.py
RUN /lsiopy/bin/python3 /tmp/patch_touch.py && rm /tmp/patch_touch.py \
 && /lsiopy/bin/python3 -c "import webstation_broker.api as a; assert any(getattr(r,'path','')=='/api/session/touch' for r in a.router.routes); print('touch ok')"
# rommking: .rar games (e.g. Dreamcast dumps) are unpacked into a per-slot cache before RetroArch boots them.
COPY rommking_rar.py /lsiopy/lib/python3.14/site-packages/webstation_broker/rommking_rar.py
COPY patch_rar.py /tmp/patch_rar.py
RUN /lsiopy/bin/python3 /tmp/patch_rar.py && rm /tmp/patch_rar.py \
 && /lsiopy/bin/python3 -c "import inspect, pathlib, tempfile, webstation_broker.emulators.retroarch as r, webstation_broker.rommking_rar as m; assert 'rommking_rar.boot_path' in inspect.getsource(r); d = pathlib.Path(tempfile.mkdtemp()); (d / 'g').mkdir(); [(d / 'g' / n).write_bytes(b'x') for n in ('a (Track 1).bin', 'a.gdi')]; assert m.boot_target(d).name == 'a.gdi'; assert m.boot_path(None, pathlib.Path('x.zip')).name == 'x.zip'; print('rar ok')"
