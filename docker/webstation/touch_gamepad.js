// rommking: keep the on-screen controller visible on phones and tablets.
// Selkies starts it hidden, offers only a sidebar toggle that RomM hides, and
// can hide it again on later state updates, so a one-shot toggle is not
// enough. Talk to the touch-gamepad library directly and re-show it whenever
// it is hidden and no real controller is connected.
(function () {
  var coarse =
    window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  if (!coarse || !(navigator.maxTouchPoints > 0)) return;
  var HOST = "touch-gamepad-host";
  var OVERLAY = "universal-touch-gamepad-controls-overlay";
  var started = false,
    setupSent = false;
  // Smaller, see-through buttons. Only top-level controls are zoomed/faded so
  // buttons nested inside a cluster are not shrunk twice. zoom also scales the
  // left/right/bottom offsets, so every control keeps its corner.
  var css = document.createElement("style");
  css.id = "rommking-touch-style";
  var O = "#" + OVERLAY + " ";
  var TOP =
    ".touch-gamepad-control:not(.touch-gamepad-control .touch-gamepad-control)";
  css.textContent =
    O +
    TOP +
    "{zoom:var(--rk-size,0.68);opacity:0.4;}" +
    O +
    TOP +
    ":active," +
    O +
    ".touch-gamepad-control.pressed{opacity:0.8;}" +
    O +
    ".settings-icon-host{opacity:0.5;}";
  (document.head || document.documentElement).appendChild(css);
  // Layout per platform: the running game's platform (from the slot's
  // /api/session/touch) picks 8-bit (d-pad, A/B), 16-bit (ABXY, L/R) or Modern
  // (two sticks, L1/L2/R1/R2: N64 stick + C-buttons, PlayStation, GameCube...).
  // A layout picked with the gear is remembered for that platform only, so a
  // Game Boy choice never follows the player into an N64 game.
  var PROFILE = "universalTouchGamepad_currentProfile";
  var CHOICES = "rommking_touch_profiles";
  var EIGHT = ["nes", "famicom", "fds", "gb", "gbc", "gamegear", "sms",
    "sg1000", "atari2600", "atari7800", "colecovision", "ngp", "ngpc",
    "wonderswan", "wonderswan-color", "tg16", "pce"];
  var MODERN = ["n64", "psx", "ps2", "ps3", "ps4", "psp", "ngc", "dc",
    "saturn", "3ds", "n3ds", "wii", "wiiu", "switch", "xbox"];
  var platform = null,
    applied = null;
  function defaultProfile(slug) {
    if (EIGHT.indexOf(slug) >= 0) return "eightBit";
    if (MODERN.indexOf(slug) >= 0) return "modern";
    return "sixteenBit";
  }
  function choices() {
    try {
      return JSON.parse(localStorage.getItem(CHOICES) || "{}") || {};
    } catch (e) {
      return {};
    }
  }
  function profileFor(slug) {
    return choices()[slug] || defaultProfile(slug);
  }
  // The gear writes PROFILE; keep that choice for the current platform.
  function rememberChoice() {
    if (!platform || !applied) return;
    try {
      var cur = localStorage.getItem(PROFILE);
      if (cur && cur !== applied) {
        var c = choices();
        if (cur === defaultProfile(platform)) delete c[platform];
        else c[platform] = cur;
        localStorage.setItem(CHOICES, JSON.stringify(c));
        applied = cur;
      }
    } catch (e) {}
  }
  function usePlatform(slug) {
    platform = slug || null;
    var want = platform ? profileFor(platform) : "sixteenBit";
    try {
      localStorage.setItem(PROFILE, want);
    } catch (e) {}
    var changed = applied !== null && applied !== want;
    applied = want;
    return changed;
  }
  async function fetchPlatform() {
    try {
      var r = await fetch("../api/session/touch", { cache: "no-store" });
      if (!r.ok) return null;
      var d = await r.json();
      return d && d.platform ? String(d.platform) : null;
    } catch (e) {
      return null;
    }
  }
  // Display mode, chosen per player with the pill next to the gear:
  // "always" keeps the buttons up; "auto" shows them for a few seconds at
  // start, fades them out, and brings them back on any tap (each touch keeps
  // them up a little longer). While faded they take no input, so the tap that
  // wakes them never presses a button by accident.
  var MODE_KEY = "rommking_touch_mode";
  var START_MS = 5000,
    TAP_MS = 4000;
  var mode = "always",
    hideTimer = null,
    faded = false;
  try {
    mode = localStorage.getItem(MODE_KEY) === "auto" ? "auto" : "always";
  } catch (e) {}
  css.textContent +=
    O +
    TOP +
    "," +
    O +
    ".settings-icon-host{transition:opacity .3s;}" +
    "#" +
    OVERLAY +
    ".rk-faded .touch-gamepad-control,#" +
    OVERLAY +
    ".rk-faded .settings-icon-host" +
    "{opacity:0 !important;pointer-events:none !important;}" +
    "#rk-touch-bar{position:fixed;top:22px;right:78px;z-index:16;display:flex;gap:6px;transition:opacity .3s;}" +
    "#rk-touch-bar.rk-faded{opacity:0;pointer-events:none;}" +
    // rommking: in portrait the room's CRT/Border/trophy row owns the top edge,
    // so Size/Buttons drop to a second row on the right instead of overlapping.
    "@media (orientation:portrait){#rk-touch-bar{top:70px;right:12px;}}" +
    ".rk-pill{padding:7px 12px;border-radius:16px;border:1px solid rgba(255,255,255,.35);background:rgba(30,30,30,.45);" +
    "color:#fff;font:600 12px system-ui,sans-serif;opacity:.6;-webkit-tap-highlight-color:transparent;}" +
    // The floating virtual-keyboard button covered the controller; retro games don't need it.
    ".virtual-keyboard-button{display:none !important;}" +
    // Never stretch the game picture: after rotating portrait -> landscape ->
    // portrait the canvas kept its landscape box and the game drew stretched.
    "#videoCanvas,#videoStream,#videoWorkerCanvas,#stream{object-fit:contain !important;}";
  var bar = null,
    modePill = null,
    sizePill = null;
  // Button size, chosen per player: zoom applied to every control, so the
  // layout keeps its proportions and each control stays in its corner.
  var SIZE_KEY = "rommking_touch_size";
  // Below about 0.6 the touch library's tap maths no longer matches the zoomed
  // buttons (only Up answered at 0.52), so the smallest size is M.
  var SIZES = { medium: 0.68, large: 0.86 };
  var SIZE_ORDER = ["medium", "large"];
  var SIZE_LABEL = { medium: "Size: M", large: "Size: L" };
  var size = "medium";
  try {
    var saved = localStorage.getItem(SIZE_KEY);
    if (SIZES[saved]) size = saved;
    else if (saved === "small") localStorage.setItem(SIZE_KEY, size);
  } catch (e) {}
  function applySize() {
    document.documentElement.style.setProperty(
      "--rk-size",
      String(SIZES[size]),
    );
    if (sizePill) sizePill.textContent = SIZE_LABEL[size];
  }
  applySize();
  function overlayEl() {
    return document.getElementById(OVERLAY);
  }
  function setFaded(f) {
    faded = f;
    var o = overlayEl();
    if (o) o.classList.toggle("rk-faded", f);
    if (bar) bar.classList.toggle("rk-faded", f);
  }
  function wake(ms) {
    if (hideTimer) clearTimeout(hideTimer);
    setFaded(false);
    if (mode === "auto")
      hideTimer = setTimeout(function () {
        setFaded(true);
      }, ms);
  }
  function label() {
    modePill.textContent =
      mode === "auto" ? "Buttons: auto-hide" : "Buttons: always";
  }
  function makePill() {
    if (bar || !document.body) return;
    bar = document.createElement("div");
    bar.id = "rk-touch-bar";
    modePill = document.createElement("button");
    modePill.type = "button";
    modePill.className = "rk-pill";
    modePill.id = "rk-touch-mode";
    label();
    modePill.addEventListener("click", function (e) {
      e.stopPropagation();
      mode = mode === "auto" ? "always" : "auto";
      try {
        localStorage.setItem(MODE_KEY, mode);
      } catch (err) {}
      label();
      wake(TAP_MS);
    });
    sizePill = document.createElement("button");
    sizePill.type = "button";
    sizePill.className = "rk-pill";
    sizePill.id = "rk-touch-size";
    sizePill.addEventListener("click", function (e) {
      e.stopPropagation();
      size = SIZE_ORDER[(SIZE_ORDER.indexOf(size) + 1) % SIZE_ORDER.length];
      try {
        localStorage.setItem(SIZE_KEY, size);
      } catch (err) {}
      applySize();
      setTimeout(inset, 50);
      wake(TAP_MS);
    });
    applySize();
    bar.appendChild(sizePill);
    bar.appendChild(modePill);
    document.body.appendChild(bar);
  }
  // Re-fit the picture after a rotation: the stream lays itself out on
  // window resize, which some phones don't deliver to nested frames when the
  // orientation flips back. Nudge it a few times while the browser settles.
  var lastPortrait = window.innerHeight > window.innerWidth;
  function nudgeLayout() {
    [250, 700, 1500].forEach(function (ms) {
      setTimeout(function () {
        window.dispatchEvent(new Event("resize"));
      }, ms);
    });
  }
  window.addEventListener("orientationchange", nudgeLayout);
  if (screen.orientation && screen.orientation.addEventListener) {
    screen.orientation.addEventListener("change", nudgeLayout);
  }
  window.addEventListener("resize", function () {
    var portrait = window.innerHeight > window.innerWidth;
    if (portrait !== lastPortrait) {
      lastPortrait = portrait;
      nudgeLayout();
    }
  });
  // Capture phase, before the stream or the buttons see the touch.
  window.addEventListener(
    "touchstart",
    function () {
      if (!started) return;
      if (mode === "auto") wake(TAP_MS);
    },
    { capture: true, passive: true },
  );
  // rommking: sideways, the border art fills the side strips where the d-pad
  // and A/B sit, so both groups move in toward the picture. The buttons are
  // drawn apart from the invisible touch area of their group (cluster), so
  // each button is matched to its cluster by position once, then the cluster
  // and its buttons move together. Taps follow: the library hit-tests every
  // button where it is drawn.
  var GROUPS = [
    ["dpadCluster", 1],
    ["faceCluster", -1],
    ["shoulderL", 1],
    ["shoulderR", -1],
  ];
  function insetShift() {
    if (window.innerWidth <= window.innerHeight) return 0;
    return Math.min(80, Math.round(window.innerWidth * 0.07));
  }
  // Match every button to the cluster whose touch area holds its centre,
  // measured with nothing moved. Runs again when the library redraws.
  function assign(o, clusters) {
    var all = o.querySelectorAll(".touch-gamepad-cluster");
    var buttons = o.querySelectorAll(".touch-gamepad-control");
    var i,
      k,
      rects = [];
    for (i = 0; i < all.length; i++) {
      all[i].style.transform = "";
      all[i]._rkKey = null;
    }
    for (i = 0; i < buttons.length; i++) buttons[i].style.transform = "";
    for (i = 0; i < all.length; i++)
      rects.push([all[i], all[i].getBoundingClientRect()]);
    clusters.forEach(function (cl) {
      cl._rkMembers = [];
    });
    for (i = 0; i < buttons.length; i++) {
      var br = buttons[i].getBoundingClientRect();
      var x = br.left + br.width / 2,
        y = br.top + br.height / 2;
      for (k = 0; k < rects.length; k++) {
        var r = rects[k][1];
        if (
          r.width &&
          x >= r.left &&
          x <= r.right &&
          y >= r.top &&
          y <= r.bottom
        ) {
          if (rects[k][0]._rkMembers) rects[k][0]._rkMembers.push(buttons[i]);
          break;
        }
      }
    }
  }
  function inset() {
    var o = overlayEl();
    if (!o) return;
    var shift = insetShift(),
      groups = [],
      fresh = false;
    GROUPS.forEach(function (g) {
      var cl = o.querySelector("[id^='cluster-" + g[0] + "']");
      if (cl) {
        groups.push([cl, g[1]]);
        if (!cl._rkMembers) fresh = true;
      }
    });
    if (!groups.length) return;
    if (fresh)
      assign(
        o,
        groups.map(function (g) {
          return g[0];
        }),
      );
    groups.forEach(function (g) {
      var cl = g[0],
        dx = shift * g[1],
        key = dx + ":" + size;
      if (cl._rkKey === key) return;
      cl.style.transform = dx ? "translateX(" + dx + "px)" : "";
      cl._rkMembers.forEach(function (b) {
        var z = parseFloat(getComputedStyle(b).zoom) || 1;
        b.style.transform = dx ? "translateX(" + dx / z + "px)" : "";
      });
      cl._rkKey = key;
    });
  }
  window.addEventListener("resize", function () {
    setTimeout(inset, 300);
  });
  function realPad() {
    try {
      var pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (var i = 0; i < pads.length; i++) {
        var p = pads[i];
        if (
          p &&
          p.connected &&
          p.id !== "Universal Touch Gamepad" &&
          p.mapping === "standard"
        )
          return true;
      }
    } catch (e) {}
    return false;
  }
  function send(type) {
    window.postMessage(
      { type: type, payload: { targetDivId: HOST, visible: true } },
      window.location.origin,
    );
  }
  function check() {
    if (!document.getElementById(HOST) || realPad()) return;
    rememberChoice();
    var o = document.getElementById(OVERLAY);
    if (!setupSent) {
      send("TOUCH_GAMEPAD_SETUP");
      setupSent = true;
      return;
    }
    if (!o || o.style.display === "none" || !o.children.length)
      send("TOUCH_GAMEPAD_VISIBILITY");
    if (o && o.classList.contains("rk-faded") !== faded)
      o.classList.toggle("rk-faded", faded);
    inset();
  }
  // A swap can move the room to another platform: re-read it now and then and
  // rebuild the controller when the layout should change.
  async function followPlatform() {
    var slug = await fetchPlatform();
    if (!slug || slug === platform) return;
    rememberChoice();
    if (usePlatform(slug) && setupSent) {
      window.postMessage(
        { type: "TOUCH_GAMEPAD_VISIBILITY", payload: { targetDivId: HOST, visible: false } },
        window.location.origin,
      );
      setTimeout(function () {
        send("TOUCH_GAMEPAD_SETUP");
        nudgeLayout();
      }, 150);
    }
  }
  async function start() {
    if (started) return;
    started = true;
    makePill();
    wake(START_MS);
    // Pick the layout before the controller is first built.
    usePlatform(await fetchPlatform());
    setTimeout(check, 600);
    setInterval(check, 1500);
    setInterval(followPlatform, 5000);
  }
  window.addEventListener("message", function (e) {
    if (
      e.origin === window.location.origin &&
      e.data &&
      e.data.type === "serverSettings"
    )
      start();
  });
  // Fallback in case the settings message came before we listened.
  setTimeout(start, 6000);
})();
