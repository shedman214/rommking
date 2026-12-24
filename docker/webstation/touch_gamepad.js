// rommking: keep the on-screen controller visible on phones and tablets.
// Selkies starts it hidden, offers only a sidebar toggle that RomM hides, and
// can hide it again on later state updates, so a one-shot toggle is not
// enough. Talk to the touch-gamepad library directly and re-show it whenever
// it is hidden and no real controller is connected.
(function () {
  var coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
  if (!coarse || !(navigator.maxTouchPoints > 0)) return;
  var HOST = "touch-gamepad-host";
  var OVERLAY = "universal-touch-gamepad-controls-overlay";
  var started = false, setupSent = false;
  // Smaller, see-through buttons. Only top-level controls are zoomed/faded so
  // buttons nested inside a cluster are not shrunk twice. zoom also scales the
  // left/right/bottom offsets, so every control keeps its corner.
  var css = document.createElement("style");
  css.id = "rommking-touch-style";
  var O = "#" + OVERLAY + " ";
  var TOP = ".touch-gamepad-control:not(.touch-gamepad-control .touch-gamepad-control)";
  css.textContent =
    O + TOP + "{zoom:var(--rk-size,0.68);opacity:0.4;}" +
    O + TOP + ":active," + O + ".touch-gamepad-control.pressed{opacity:0.8;}" +
    O + ".settings-icon-host{opacity:0.5;}";
  (document.head || document.documentElement).appendChild(css);
  // First visit: start on the compact 16-bit layout (d-pad, ABXY, L/R,
  // Start/Select). The gear icon still switches layouts and is remembered.
  try {
    if (!localStorage.getItem("universalTouchGamepad_currentProfile"))
      localStorage.setItem("universalTouchGamepad_currentProfile", "sixteenBit");
  } catch (e) {}
  // Display mode, chosen per player with the pill next to the gear:
  // "always" keeps the buttons up; "auto" shows them for a few seconds at
  // start, fades them out, and brings them back on any tap (each touch keeps
  // them up a little longer). While faded they take no input, so the tap that
  // wakes them never presses a button by accident.
  var MODE_KEY = "rommking_touch_mode";
  var START_MS = 5000, TAP_MS = 4000;
  var mode = "always", hideTimer = null, faded = false;
  try { mode = localStorage.getItem(MODE_KEY) === "auto" ? "auto" : "always"; } catch (e) {}
  css.textContent +=
    O + TOP + "," + O + ".settings-icon-host{transition:opacity .3s;}" +
    "#" + OVERLAY + ".rk-faded .touch-gamepad-control,#" + OVERLAY + ".rk-faded .settings-icon-host" +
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
  var bar = null, modePill = null, sizePill = null;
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
    document.documentElement.style.setProperty("--rk-size", String(SIZES[size]));
    if (sizePill) sizePill.textContent = SIZE_LABEL[size];
  }
  applySize();
  function overlayEl() { return document.getElementById(OVERLAY); }
  function setFaded(f) {
    faded = f;
    var o = overlayEl();
    if (o) o.classList.toggle("rk-faded", f);
    if (bar) bar.classList.toggle("rk-faded", f);
  }
  function wake(ms) {
    if (hideTimer) clearTimeout(hideTimer);
    setFaded(false);
    if (mode === "auto") hideTimer = setTimeout(function () { setFaded(true); }, ms);
  }
  function label() { modePill.textContent = mode === "auto" ? "Buttons: auto-hide" : "Buttons: always"; }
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
      try { localStorage.setItem(MODE_KEY, mode); } catch (err) {}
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
      try { localStorage.setItem(SIZE_KEY, size); } catch (err) {}
      applySize();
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
      setTimeout(function () { window.dispatchEvent(new Event("resize")); }, ms);
    });
  }
  window.addEventListener("orientationchange", nudgeLayout);
  if (screen.orientation && screen.orientation.addEventListener) {
    screen.orientation.addEventListener("change", nudgeLayout);
  }
  window.addEventListener("resize", function () {
    var portrait = window.innerHeight > window.innerWidth;
    if (portrait !== lastPortrait) { lastPortrait = portrait; nudgeLayout(); }
  });
  // Capture phase, before the stream or the buttons see the touch.
  window.addEventListener("touchstart", function () {
    if (!started) return;
    if (mode === "auto") wake(TAP_MS);
  }, { capture: true, passive: true });
  function realPad() {
    try {
      var pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (var i = 0; i < pads.length; i++) {
        var p = pads[i];
        if (p && p.connected && p.id !== "Universal Touch Gamepad" && p.mapping === "standard") return true;
      }
    } catch (e) {}
    return false;
  }
  function send(type) {
    window.postMessage({ type: type, payload: { targetDivId: HOST, visible: true } }, window.location.origin);
  }
  function check() {
    if (!document.getElementById(HOST) || realPad()) return;
    var o = document.getElementById(OVERLAY);
    if (!setupSent) { send("TOUCH_GAMEPAD_SETUP"); setupSent = true; return; }
    if (!o || o.style.display === "none" || !o.children.length) send("TOUCH_GAMEPAD_VISIBILITY");
    if (o && o.classList.contains("rk-faded") !== faded) o.classList.toggle("rk-faded", faded);
  }
  function start() {
    if (started) return;
    started = true;
    makePill();
    wake(START_MS);
    setTimeout(check, 600);
    setInterval(check, 1500);
  }
  window.addEventListener("message", function (e) {
    if (e.origin === window.location.origin && e.data && e.data.type === "serverSettings") start();
  });
  // Fallback in case the settings message came before we listened.
  setTimeout(start, 6000);
})();
