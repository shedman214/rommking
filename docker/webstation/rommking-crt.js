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
      try {
        t = sessionStorage.getItem("collab_seat_" + inv);
      } catch (e) {
        /* ignore */
      }
    }
    return t;
  }
  function remember(game, on) {
    try {
      localStorage.setItem(KEY + game, on ? "1" : "0");
    } catch (e) {
      /* ignore */
    }
  }
  function wanted(game) {
    try {
      return localStorage.getItem(KEY + game) === "1";
    } catch (e) {
      return false;
    }
  }

  var css = document.createElement("style");
  css.textContent =
    // rommking: CRT, Border and the trophy share one row at the top left, so
    // they never sit on top of each other (or the touch controller's pills).
    "#rk-tools{position:fixed;left:12px;top:12px;z-index:2147483000;display:flex;flex-wrap:wrap;gap:8px;" +
    "max-width:calc(100vw - 84px);pointer-events:none}" +
    "#rk-tools button{pointer-events:auto;display:none;align-items:center;gap:6px;" +
    "min-height:36px;padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.3);" +
    "background:rgba(10,10,18,.62);color:#fff;font:600 13px/1 system-ui,sans-serif;cursor:pointer;" +
    "backdrop-filter:blur(6px);-webkit-tap-highlight-color:transparent;opacity:.85;white-space:nowrap}" +
    "#rk-tools button:hover{opacity:1}" +
    "#rk-tools button.on{background:rgba(124,92,255,.78);border-color:rgba(190,170,255,.9)}" +
    "#rk-tools button[disabled]{opacity:.5;cursor:wait}" +
    "@media (pointer:coarse){#rk-tools{top:8px;left:8px}#rk-tools button{min-height:40px;font-size:12px}}";
  document.head.appendChild(css);
  var tools = document.createElement("div");
  tools.id = "rk-tools";
  document.body.appendChild(tools);

  var btn = document.createElement("button");
  btn.id = "rk-crt";
  btn.type = "button";
  btn.title = "CRT look (scanlines)";
  btn.setAttribute("aria-pressed", "false");
  btn.innerHTML = '<span aria-hidden="true">📺</span><span>CRT</span>';
  tools.appendChild(btn);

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
      var r = await fetch(
        "api/session/crt?" + new URLSearchParams({ token: state.tok }),
        { method: "POST" },
      );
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

  // rommking: Border button (the game's frame), next to CRT. With one border
  // it switches it off and on; with several it opens a menu to pick one (or
  // Off). The choice is remembered per game on this device, by border key
  // ("0" = Off; the older "1" means the default border).
  var bbtn = document.createElement("button");
  bbtn.id = "rk-bezel";
  bbtn.type = "button";
  bbtn.title = "Game border";
  bbtn.setAttribute("aria-pressed", "false");
  bbtn.innerHTML = '<span aria-hidden="true">🖼️</span><span>Border</span>';
  tools.appendChild(bbtn);
  var menuCss = document.createElement("style");
  menuCss.textContent =
    "#rk-bezel-menu{position:fixed;z-index:2147483001;min-width:220px;max-width:min(320px,calc(100vw - 24px));" +
    "max-height:min(60vh,420px);overflow:auto;padding:6px;border-radius:14px;border:1px solid rgba(255,255,255,.25);" +
    "background:rgba(14,14,24,.94);backdrop-filter:blur(8px);box-shadow:0 10px 30px rgba(0,0,0,.5);display:none}" +
    "#rk-bezel-menu button{display:flex;width:100%;align-items:center;gap:8px;min-height:40px;padding:8px 12px;" +
    "border:0;border-radius:10px;background:none;color:#fff;font:500 13px/1.25 system-ui,sans-serif;text-align:left;cursor:pointer}" +
    "#rk-bezel-menu button:hover,#rk-bezel-menu button:focus-visible{background:rgba(255,255,255,.1);outline:none}" +
    "#rk-bezel-menu button[aria-checked=true]{background:rgba(124,92,255,.55)}" +
    "#rk-bezel-menu .rk-check{width:16px;flex:none;text-align:center}";
  document.head.appendChild(menuCss);
  var menu = document.createElement("div");
  menu.id = "rk-bezel-menu";
  menu.setAttribute("role", "menu");
  document.body.appendChild(menu);
  var bstate = {
    on: false,
    busy: false,
    ready: false,
    options: [],
    current: 0,
    // client: this page draws the border over the video (emulators without
    // RetroArch's overlays, such as PCSX2).
    client: false,
    // draw: RetroArch game, but this border's hole is not where RetroArch
    // draws the picture, so this page draws the border and moves the
    // picture (from `game`) into the hole.
    draw: false,
    game: null,
  };
  // The drawn border: a 16:9 picture laid over the video's picture area.
  var overlay = document.createElement("img");
  overlay.id = "rk-bezel-overlay";
  overlay.alt = "";
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.cssText =
    "position:fixed;z-index:2147482000;pointer-events:none;display:none;" +
    "object-fit:fill;left:0;top:0;width:0;height:0";
  document.body.appendChild(overlay);
  function videoBox() {
    var v = document.querySelector("video");
    if (!v) return null;
    // Measure the untransformed video (fitVideo moves it).
    var moved = v.style.transform;
    if (moved) v.style.transform = "";
    var r = v.getBoundingClientRect();
    if (moved) v.style.transform = moved;
    if (!r.width || !r.height) return null;
    var vw = v.videoWidth || 16;
    var vh = v.videoHeight || 9;
    // The video is letterboxed inside its element (object-fit: contain).
    var k = Math.min(r.width / vw, r.height / vh);
    var w = vw * k;
    var h = vh * k;
    return {
      left: r.left + (r.width - w) / 2,
      top: r.top + (r.height - h) / 2,
      width: w,
      height: h,
      // Picture offset inside the element, and screen px per stream px.
      ox: (r.width - w) / 2,
      oy: (r.height - h) / 2,
      k: w / vw,
      vw: vw,
      vh: vh,
    };
  }
  // Move the stream picture so the game's place (bstate.game) lands in the
  // current border's hole. Both are in 1920x1080 stream pixels.
  function fitVideo(b) {
    var v = document.querySelector("video");
    if (!v) return;
    var o = bstate.options[bstate.current];
    var g = bstate.game;
    var win = o && o.window;
    if (!bstate.draw || !bstate.on || !b || !g || !win) {
      if (v.style.transform) {
        v.style.transform = "";
        v.style.transformOrigin = "";
      }
      return;
    }
    var unit = b.vw / 1920;
    var sx = win[2] / g[2];
    var sy = win[3] / g[3];
    var tx = b.k * unit * (win[0] - g[0] * sx);
    var ty = b.k * unit * (win[1] - g[1] * sy);
    v.style.transformOrigin = b.ox + "px " + b.oy + "px";
    v.style.transform =
      "translate(" + tx + "px," + ty + "px) scale(" + sx + "," + sy + ")";
  }
  function placeOverlay() {
    var b = videoBox();
    fitVideo(b);
    if (!(bstate.client || bstate.draw) || !bstate.on || !b) {
      overlay.style.display = "none";
      return;
    }
    overlay.style.left = b.left + "px";
    overlay.style.top = b.top + "px";
    overlay.style.width = b.width + "px";
    overlay.style.height = b.height + "px";
    overlay.style.display = "block";
  }
  function drawOverlay() {
    if ((bstate.client || bstate.draw) && bstate.on) {
      var src =
        "api/session/bezel/" +
        bstate.current +
        "/image?" +
        new URLSearchParams({ token: state.tok });
      if (overlay.getAttribute("src") !== src) overlay.setAttribute("src", src);
    }
    placeOverlay();
  }
  window.addEventListener("resize", placeOverlay);
  document.addEventListener("fullscreenchange", placeOverlay);
  setInterval(placeOverlay, 1000);
  function bcurrentLabel() {
    var o = bstate.options[bstate.current];
    return o ? o.label : "";
  }
  function bshow(on) {
    bstate.on = on;
    // rommking: the touch controls (selkies page, same origin) turn solid while a border shows.
    try {
      localStorage.setItem("rommking_border_on", on ? "1" : "0");
    } catch (e) {}
    bbtn.classList.toggle("on", on);
    bbtn.setAttribute("aria-pressed", on ? "true" : "false");
    bbtn.lastChild.textContent = on ? "Border on" : "Border";
    bbtn.title =
      on && bcurrentLabel() ? "Border: " + bcurrentLabel() : "Game border";
  }
  // index: a border, -1 for Off, undefined to switch off and back on.
  async function bpick(index) {
    if (bstate.busy || !state.tok) return false;
    bstate.busy = true;
    bbtn.disabled = true;
    try {
      var q = { token: state.tok };
      if (index !== undefined) q.index = String(index);
      var r = await fetch("api/session/bezel?" + new URLSearchParams(q), {
        method: "POST",
      });
      if (!r.ok) return false;
      var d = await r.json();
      if (typeof d.current === "number") bstate.current = d.current;
      bstate.draw = !!d.draw;
      if (Array.isArray(d.game)) bstate.game = d.game;
      bshow(!!d.bezel);
      drawOverlay();
      return true;
    } catch (e) {
      return false;
    } finally {
      bstate.busy = false;
      bbtn.disabled = false;
    }
  }
  function closeMenu() {
    menu.style.display = "none";
    bbtn.setAttribute("aria-expanded", "false");
  }
  function openMenu() {
    menu.innerHTML = "";
    var items = bstate.options.map(function (o, i) {
      return { label: o.label, index: i, key: o.key };
    });
    items.push({ label: "Off", index: -1, key: "0" });
    items.forEach(function (it) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "menuitemradio");
      var checked =
        it.index === -1 ? !bstate.on : bstate.on && bstate.current === it.index;
      b.setAttribute("aria-checked", checked ? "true" : "false");
      b.innerHTML =
        '<span class="rk-check" aria-hidden="true">' +
        (checked ? "✓" : "") +
        "</span><span></span>";
      b.lastChild.textContent = it.label;
      b.addEventListener("click", async function () {
        closeMenu();
        await bpick(it.index);
      });
      menu.appendChild(b);
    });
    var r = bbtn.getBoundingClientRect();
    menu.style.left =
      Math.max(8, Math.min(r.left, window.innerWidth - 240)) + "px";
    menu.style.top = r.bottom + 6 + "px";
    menu.style.display = "block";
    bbtn.setAttribute("aria-expanded", "true");
    var first =
      menu.querySelector("button[aria-checked=true]") ||
      menu.querySelector("button");
    if (first) first.focus();
  }
  document.addEventListener("click", function (e) {
    if (
      menu.style.display === "block" &&
      !menu.contains(e.target) &&
      e.target !== bbtn &&
      !bbtn.contains(e.target)
    )
      closeMenu();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && menu.style.display === "block") {
      closeMenu();
      bbtn.focus();
    }
  });
  bbtn.addEventListener("click", async function () {
    if (bstate.options.length > 1) {
      if (menu.style.display === "block") closeMenu();
      else openMenu();
      return;
    }
    await bpick(undefined);
  });
  async function bprobe() {
    if (bstate.ready || !state.tok) return;
    try {
      var r = await fetch(
        "api/session/bezel?" + new URLSearchParams({ token: state.tok }),
      );
      if (!r.ok) return;
      var d = await r.json();
      if (!d.available) return;
      bstate.ready = true;
      bstate.options = Array.isArray(d.options) ? d.options : [];
      bstate.current = typeof d.current === "number" ? d.current : 0;
      bstate.client = !!d.client;
      bstate.draw = !!d.draw;
      bstate.game = Array.isArray(d.game) ? d.game : null;
      bshow(!!d.on);
      drawOverlay();
      bbtn.setAttribute(
        "aria-haspopup",
        bstate.options.length > 1 ? "menu" : "false",
      );
      bbtn.style.display = "inline-flex";
      // The border picked on RomKing (per game, on the account) comes first,
      // so the session already starts with it.
    } catch (e) {
      /* not ready */
    }
  }

  // rommking: trophy button. The achievements panel lives in RomKing (around
  // this room), so the button only asks the page that embeds us to open it.
  var tbtn = document.createElement("button");
  tbtn.id = "rk-trophy";
  tbtn.type = "button";
  tbtn.title = "Achievements";
  tbtn.setAttribute("aria-label", "Achievements");
  tbtn.innerHTML = '<span aria-hidden="true">🏆</span>';
  tools.appendChild(tbtn);
  tbtn.addEventListener("click", function () {
    try {
      window.parent.postMessage({ type: "rommking:achievements" }, "*");
    } catch (e) {
      /* ignore */
    }
  });
  // Shown on every device (RomKing's own bar hides in fullscreen), but only
  // once RomKing says this game has a RetroAchievements set.
  var trophy = { controller: false, available: false };
  function showTrophy() {
    trophy.controller = true;
    updateTrophy();
  }
  function updateTrophy() {
    var embedded = window.parent && window.parent !== window;
    tbtn.style.display =
      embedded && trophy.controller && trophy.available
        ? "inline-flex"
        : "none";
  }
  window.addEventListener("message", function (e) {
    if (e.source !== window.parent) return;
    var d = e.data;
    if (d && d.type === "rommking:achievements-available") {
      trophy.available = !!d.value;
      updateTrophy();
    }
  });

  // rommking: achievement unlock sound. RetroArch logs each unlock; we ask for
  // this launch's unlocks every couple of seconds and tell RomKing (around this
  // room) about new ones, so it can play the player's chosen sound (and turn
  // the game down for a moment so it is heard).
  var cheevo = { started: false, launch: null, seen: 0 };
  async function cheevoPoll() {
    var wait = document.hidden ? 6000 : 2000;
    if (trophy.available && state.tok) {
      try {
        var r = await fetch(
          "api/session/achievements?" +
            new URLSearchParams({ token: state.tok }),
        );
        // Session over, or a broker without the route: stop asking.
        if (r.status === 403 || r.status === 404) return;
        if (r.ok) {
          var d = await r.json();
          var awards = Array.isArray(d.awards) ? d.awards : [];
          if (cheevo.launch === null || d.launch !== cheevo.launch) {
            // First look: what is already there is old news. A relaunch
            // (new launch marker) starts counting from zero.
            var relaunch = cheevo.launch !== null;
            cheevo.launch = d.launch;
            cheevo.seen = relaunch ? 0 : awards.length;
          }
          for (; cheevo.seen < awards.length; cheevo.seen++) {
            var a = awards[cheevo.seen];
            try {
              window.parent.postMessage(
                {
                  type: "rommking:achievement-unlocked",
                  id: a.id,
                  title: a.title,
                },
                "*",
              );
            } catch (e) {
              /* ignore */
            }
          }
        }
      } catch (e) {
        /* try again */
      }
    }
    setTimeout(cheevoPoll, wait);
  }
  function startCheevo() {
    if (cheevo.started) return;
    cheevo.started = true;
    if (window.parent && window.parent !== window) cheevoPoll();
  }

  // Find out whether this player controls a RetroArch game; retry while the session starts.
  var tries = 0;
  async function probe() {
    tries += 1;
    state.tok = token();
    if (!state.tok) return;
    try {
      var r = await fetch(
        "api/session/context?" + new URLSearchParams({ token: state.tok }),
      );
      if (r.ok) {
        var c = await r.json();
        // The trophy works for any emulator (only RetroArch can pause, though).
        if (c.userRole === "controller" && c.phase !== "ended") showTrophy();
        // Borders too: RetroArch draws them, and this page draws them for the rest.
        if (c.userRole === "controller" && c.phase !== "ended") bprobe();
        if (
          c.userRole === "controller" &&
          c.emulator === "retroarch" &&
          c.phase !== "ended"
        ) {
          state.game = String(c.gameName || c.sessionId || "game");
          startCheevo();
          btn.style.display = "inline-flex";
          bprobe();
          if (!state.ready) {
            state.ready = true;
            // Give RetroArch a moment to load the game, then restore this game's choice.
            if (wanted(state.game))
              setTimeout(function () {
                if (!state.on) toggle();
              }, 6000);
          }
          return;
        }
      }
    } catch (e) {
      /* not ready yet */
    }
    if (tries < 40) setTimeout(probe, 3000);
  }
  probe();
})();
