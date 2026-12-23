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
    "@media (pointer:coarse){#rk-crt{min-height:40px;font-size:12px;top:8px;left:8px}}" +
    "#rk-bezel{position:fixed;top:12px;z-index:2147483000;display:none;align-items:center;gap:6px;" +
    "min-height:36px;padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.3);" +
    "background:rgba(10,10,18,.62);color:#fff;font:600 13px/1 system-ui,sans-serif;cursor:pointer;" +
    "backdrop-filter:blur(6px);-webkit-tap-highlight-color:transparent;opacity:.85}" +
    "#rk-bezel:hover{opacity:1}#rk-bezel.on{background:rgba(124,92,255,.78);border-color:rgba(190,170,255,.9)}" +
    "#rk-bezel[disabled]{opacity:.5;cursor:wait}" +
    "@media (pointer:coarse){#rk-bezel{min-height:40px;font-size:12px;top:8px}}";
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

  // rommking: Border button (the game's frame), next to CRT. On by default;
  // switching it off is remembered per game on this device.
  var BKEY = "rommking_bezel_";
  var bbtn = document.createElement("button");
  bbtn.id = "rk-bezel";
  bbtn.type = "button";
  bbtn.title = "Game border";
  bbtn.setAttribute("aria-pressed", "false");
  bbtn.innerHTML = '<span aria-hidden="true">🖼️</span><span>Border</span>';
  document.body.appendChild(bbtn);
  var bstate = { on: false, busy: false, ready: false };
  function bshow(on) {
    bstate.on = on;
    bbtn.classList.toggle("on", on);
    bbtn.setAttribute("aria-pressed", on ? "true" : "false");
    bbtn.lastChild.textContent = on ? "Border on" : "Border";
  }
  function bplace() {
    var r = btn.getBoundingClientRect();
    bbtn.style.left = Math.round((r.width ? r.right : 12) + 8) + "px";
  }
  function bwantedOff(game) {
    try { return localStorage.getItem(BKEY + game) === "0"; } catch (e) { return false; }
  }
  async function btoggle() {
    if (bstate.busy || !state.tok) return false;
    bstate.busy = true;
    bbtn.disabled = true;
    try {
      var r = await fetch("api/session/bezel?" + new URLSearchParams({ token: state.tok }), { method: "POST" });
      if (!r.ok) return false;
      var d = await r.json();
      bshow(!!d.bezel);
      return true;
    } catch (e) {
      return false;
    } finally {
      bstate.busy = false;
      bbtn.disabled = false;
    }
  }
  bbtn.addEventListener("click", async function () {
    if (await btoggle()) {
      try { localStorage.setItem(BKEY + state.game, bstate.on ? "1" : "0"); } catch (e) { /* ignore */ }
    }
  });
  async function bprobe() {
    if (bstate.ready || !state.tok) return;
    try {
      var r = await fetch("api/session/bezel?" + new URLSearchParams({ token: state.tok }));
      if (!r.ok) return;
      var d = await r.json();
      if (!d.available) return;
      bstate.ready = true;
      bshow(!!d.on);
      bplace();
      bbtn.style.display = "inline-flex";
      window.addEventListener("resize", bplace);
      if (bwantedOff(state.game)) setTimeout(function () { if (bstate.on) btoggle(); }, 6000);
    } catch (e) { /* not ready */ }
  }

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
          bprobe();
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
