// rommking: "CRT" button on the stream room page for RetroArch games.
// Shown to the player in control (same rule as the room's Menu button). It
// switches RetroArch's CRT look (scanlines + phosphor mask) on or off live via
// POST api/session/crt, and remembers the choice per game on this device: the
// next time that game starts, the CRT look comes back on by itself.
(function () {
  "use strict";
  if (window.__rommkingCrt) return;
  window.__rommkingCrt = true;

  var KEY = "rommking_crt_";
  function token() {
    var q = new URLSearchParams(location.search);
    var t = q.get("token");
    var inv = q.get("invite");
    if (!t && inv) {
      try { t = sessionStorage.getItem("collab_seat_" + inv); } catch (e) { /* ignore */ }
    }
    return t;
  }
  function remember(game, on) {
    try { localStorage.setItem(KEY + game, on ? "1" : "0"); } catch (e) { /* ignore */ }
  }
  function wanted(game) {
    try { return localStorage.getItem(KEY + game) === "1"; } catch (e) { return false; }
  }

  var css = document.createElement("style");
  css.textContent =
    "#rk-crt{position:fixed;left:12px;top:12px;z-index:2147483000;display:none;align-items:center;gap:6px;" +
    "min-height:36px;padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.3);" +
    "background:rgba(10,10,18,.62);color:#fff;font:600 13px/1 system-ui,sans-serif;cursor:pointer;" +
    "backdrop-filter:blur(6px);-webkit-tap-highlight-color:transparent;opacity:.85}" +
    "#rk-crt:hover{opacity:1}#rk-crt.on{background:rgba(124,92,255,.78);border-color:rgba(190,170,255,.9)}" +
    "#rk-crt[disabled]{opacity:.5;cursor:wait}" +
    "@media (pointer:coarse){#rk-crt{min-height:40px;font-size:12px;top:8px;left:8px}}";
  document.head.appendChild(css);

  var btn = document.createElement("button");
  btn.id = "rk-crt";
  btn.type = "button";
  btn.title = "CRT look (scanlines)";
  btn.setAttribute("aria-pressed", "false");
  btn.innerHTML = '<span aria-hidden="true">📺</span><span>CRT</span>';
  document.body.appendChild(btn);

  var state = { on: false, game: "", tok: null, ready: false, busy: false };
  function show(on) {
    state.on = on;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.lastChild.textContent = on ? "CRT on" : "CRT";
  }

  async function toggle() {
    if (state.busy || !state.tok) return false;
    state.busy = true;
    btn.disabled = true;
    try {
      var r = await fetch("api/session/crt?" + new URLSearchParams({ token: state.tok }), { method: "POST" });
      if (!r.ok) return false;
      var d = await r.json();
      show(!!d.crt);
      return true;
    } catch (e) {
      return false;
    } finally {
      state.busy = false;
      btn.disabled = false;
    }
  }

  btn.addEventListener("click", async function () {
    if (await toggle()) remember(state.game, state.on);
  });

  // Find out whether this player controls a RetroArch game; retry while the session starts.
  var tries = 0;
  async function probe() {
    tries += 1;
    state.tok = token();
    if (!state.tok) return;
    try {
      var r = await fetch("api/session/context?" + new URLSearchParams({ token: state.tok }));
      if (r.ok) {
        var c = await r.json();
        if (c.userRole === "controller" && c.emulator === "retroarch" && c.phase !== "ended") {
          state.game = String(c.gameName || c.sessionId || "game");
          btn.style.display = "inline-flex";
          if (!state.ready) {
            state.ready = true;
            // Give RetroArch a moment to load the game, then restore this game's choice.
            if (wanted(state.game)) setTimeout(function () { if (!state.on) toggle(); }, 6000);
          }
          return;
        }
      }
    } catch (e) { /* not ready yet */ }
    if (tries < 40) setTimeout(probe, 3000);
  }
  probe();
})();
