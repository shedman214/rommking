// useGamepad
//
// Universal gamepad support. Translates D-pad / left-stick presses into
// synthetic KeyboardEvents so the normal DOM focus model and Vue click
// handlers work out of the box on a controller: no bespoke spatial-nav
// engine required. Face buttons run direct actions (click the focused
// element, open a menu, nav sections) because synthetic keyboard events
// have `isTrusted=false` and don't trigger the default activation
// behaviour on <a href> / <button type="submit">: a direct .click() is
// the only reliable path there.
//
// Mapping (Standard Gamepad):
//   D-pad up / down / left / right → Arrow{Up,Down,Left,Right}
//   Left stick (above threshold)   → Arrow* (with initial delay + repeat)
//   A button (0)                   → activate focused element (click)
//   B button (1)                   → Escape, else history back
//   Back / Select (8)              → same as B
//   Start (9)                      → open user menu
//   LB (4) / RB (5)                → AppNav section prev / next (cyclic)
//   LT / RT and right stick up/down → previous / next page of content
//
// Action buttons (A/B/Back/Start/LB/RB) fire once per press (no repeat),
// so a held face button doesn't shotgun actions. Synthetic-key buttons
// (arrows) use the v1 console input cadence: 350ms initial delay, 120ms
// repeat.
//
// Two contexts suppress this translation:
//   * Game running (storePlaying.playing): the emulator reads the pad
//     itself, so all translation is off. Otherwise B (shared by Circle /
//     Nintendo-A in the standard mapping) would quit the game. Holding
//     Select+Start instead fires `gamepad:exitchord`; a player opts into
//     a pad exit by listening for it.
//   * Controller-test screen (ACTIONS_DISABLED_PATHS): built-in actions
//     are muted so every button can be pressed and inspected in place.
import { useEventListener } from "@vueuse/core";
import { nextTick, onBeforeUnmount } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useInputModality } from "@/composables/useInputModality";
import {
  NAV_TARGETS,
  navDestinationAt,
} from "@/composables/useNavDestinations";
import { usePadRafFn } from "@/composables/usePadRafFn";
import { useUISettings } from "@/composables/useUISettings";
import { hasOpenEscapable } from "@/lib/overlays/RDialog/escapeStack.js";
import storePlaying from "@/stores/playing";
import {
  hasUsablePad,
  isUsablePad,
  padActivationTarget,
} from "@/utils/gamepad";

// Routes where useGamepad's built-in actions (back, activate, section
// nav, user menu) must NOT fire, so every button stays inspectable in
// place. The controller-debug "test" screen needs this: otherwise B
// pops history and A clicks before the press can even be seen.
const ACTIONS_DISABLED_PATHS = new Set<string>(["/controller-debug"]);

const INITIAL_DELAY_MS = 350;
const REPEAT_MS = 120;
const PAGE_REPEAT_MS = 250;
export const AXIS_THRESHOLD = 0.5;
// Outlasts anything a game itself binds to Select+Start.
export const EXIT_CHORD_HOLD_MS = 1500;

// Short symbolic name → W3C standard-mapping button index, so a view can
// read raw pad state without memorising indices. Exhaustive over the standard
// 0..16 range; anything past that has no name.
export const PAD_BUTTON = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  lt: 6,
  rt: 7,
  back: 8,
  start: 9,
  l3: 10,
  r3: 11,
  "dpad-up": 12,
  "dpad-down": 13,
  "dpad-left": 14,
  "dpad-right": 15,
  home: 16,
} as const;

// The `name` field on the `gamepad:buttondown` event; `undefined` past 16.
const BUTTON_NAMES: Record<number, string> = Object.fromEntries(
  Object.entries(PAD_BUTTON).map(([name, index]) => [index, name]),
);

export interface GamepadButtonEventDetail {
  /** W3C standard-mapping button index. */
  index: number;
  /** Symbolic name (e.g. "y", "rt", "dpad-up"). Undefined past 16. */
  name?: string;
}

// Augment the global event map so listeners get typed `detail`s
// without per-call-site casts.
declare global {
  interface WindowEventMap {
    "gamepad:buttondown": CustomEvent<GamepadButtonEventDetail>;
    "gamepad:exitchord": Event;
  }
}

type Binding = { key: string; code: string };

const ARROWS = {
  up: { key: "ArrowUp", code: "ArrowUp" },
  down: { key: "ArrowDown", code: "ArrowDown" },
  left: { key: "ArrowLeft", code: "ArrowLeft" },
  right: { key: "ArrowRight", code: "ArrowRight" },
} satisfies Record<string, Binding>;

const ESCAPE: Binding = { key: "Escape", code: "Escape" };
const PAGE_KEYS = {
  up: { key: "PageUp", code: "PageUp" },
  down: { key: "PageDown", code: "PageDown" },
};

// Standard gamepad button index → synthetic keyboard event. Only the
// navigational keys live here (arrows); face buttons and bumpers get
// handled by BUTTON_ACTIONS below where a .click() / router.push() can
// actually do the thing.
const BUTTON_MAP: Record<number, Binding | undefined> = {
  12: ARROWS.up,
  13: ARROWS.down,
  14: ARROWS.left,
  15: ARROWS.right,
};

const padEvents = new WeakSet<Event>();

/** True when `event` is a key useGamepad dispatched for the pad. */
export function isPadEvent(event: Event): boolean {
  return padEvents.has(event);
}

// Other mappings don't guarantee the Back/Start indices.
function holdsExitChord(pad: Gamepad): boolean {
  return (
    pad.mapping === "standard" &&
    !!pad.buttons[PAD_BUTTON.back]?.pressed &&
    !!pad.buttons[PAD_BUTTON.start]?.pressed
  );
}

// Returns true when a handler claimed the keydown with preventDefault.
function dispatchKey(binding: Binding): boolean {
  const target =
    (document.activeElement as HTMLElement | null) ?? document.body;
  const init: KeyboardEventInit = {
    key: binding.key,
    code: binding.code,
    bubbles: true,
    cancelable: true,
  };
  const fire = (type: string) => {
    const event = new KeyboardEvent(type, init);
    padEvents.add(event);
    return target.dispatchEvent(event);
  };
  const claimed = !fire("keydown");
  fire("keyup");
  return claimed;
}

type ButtonState = { pressed: boolean; nextRepeatAt: number };
type AxisState = { direction: -1 | 0 | 1; nextAt: number };
type PadState = {
  buttons: Record<number, ButtonState>;
  axes: Record<"x" | "y" | "page", AxisState>;
  pageLocked: boolean;
};

function freshAxis(): AxisState {
  return { direction: 0, nextAt: 0 };
}

let installed = false;

export function useGamepad() {
  // Resolved here (setup context) so install() can reach them from inside
  // the RAF loop without needing the component instance.
  const router = useRouter();
  const route = useRoute();

  const playingStore = storePlaying();
  const { gamepadNavigation } = useUISettings();

  function cycleSection(step: -1 | 1) {
    const current = navDestinationAt(route.path);
    // Off the nav sections (e.g. on /rom/:id), Home is the predictable
    // landing spot for either bumper.
    if (!current) {
      if (route.path !== "/") void router.push("/");
      return;
    }
    const at = NAV_TARGETS.findIndex(({ id }) => id === current);
    const next =
      NAV_TARGETS[(at + step + NAV_TARGETS.length) % NAV_TARGETS.length]!;
    if (next.to !== route.path) void router.push(next.to);
  }

  // A is polled before the D-pad, so wait for that poll's arrows to queue
  // their render, then for the render, before reading the active option.
  function activateFocused() {
    const from = route.path;
    queueMicrotask(() => {
      void nextTick(() => {
        if (
          route.path !== from ||
          gamepadNavigation.value === false ||
          !document.hasFocus() ||
          (playingStore.playing && !hasOpenEscapable())
        )
          return;
        padActivationTarget(document.activeElement)?.click();
      });
    });
  }

  // Opens the app-wide user menu. UserMenu.vue marks its activator with
  // `data-user-menu-trigger` so we can find it regardless of which view
  // is mounted: the nav is always in the DOM.
  function openUserMenu() {
    const trigger = document.querySelector<HTMLElement>(
      "[data-user-menu-trigger]",
    );
    trigger?.click();
  }

  // B is Escape first; only a press no handler claims pops history, so one
  // B never both dismisses something and navigates.
  function goBack() {
    if (!dispatchKey(ESCAPE)) router.back();
  }

  // Grid handlers claim PageUp/PageDown. On ordinary pages, scroll the nearest
  // scrollable region instead, without relying on synthetic browser defaults.
  function pageMove(direction: -1 | 1) {
    if (dispatchKey(direction < 0 ? PAGE_KEYS.up : PAGE_KEYS.down)) return;
    let node = document.activeElement?.parentElement;
    while (node && node !== document.body) {
      if (
        /^(auto|scroll)$/.test(getComputedStyle(node).overflowY) &&
        node.scrollHeight > node.clientHeight
      ) {
        node.scrollBy({ top: direction * node.clientHeight * 0.85 });
        return;
      }
      node = node.parentElement;
    }
    window.scrollBy({ top: direction * window.innerHeight * 0.85 });
  }

  // Button-index → zero-argument action. Unlike BUTTON_MAP these don't
  // fire a repeat while held; one press = one action.
  const BUTTON_ACTIONS: Record<number, () => void> = {
    0: activateFocused, //          A / Cross: activate (navigate/click)
    1: goBack, //                   B / Circle: Escape, else history back
    4: () => cycleSection(-1), //   LB / L1: previous AppNav section
    5: () => cycleSection(1), //    RB / R1: next AppNav section
    6: () => pageMove(-1), //       LT / L2: previous page
    7: () => pageMove(1), //        RT / R2: next page
    8: goBack, //                   Back / Share: same as B
    9: openUserMenu, //             Start / Options: open user menu
  };

  // Only activation and dismissal actions stay live under an open overlay.
  // Arrows still navigate the active overlay, not the app chrome behind it.
  const OVERLAY_SAFE_BUTTONS = new Set([0, 1, 8]);

  function install() {
    if (installed) return;
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    installed = true;

    const states: Record<string, PadState> = {};
    const { setModality } = useInputModality();
    let chordHeldSince: number | null = null;
    // Cleared only on release, so a chord still held after its dialog is
    // cancelled doesn't reopen it.
    let chordFired = false;

    const onAnyInput = () => setModality("pad");
    useEventListener(window, "gamepadconnected", () => setModality("pad"));
    // Polling pauses with the last pad gone, so release its held chord here.
    useEventListener(window, "gamepaddisconnected", () => {
      if (hasUsablePad()) return;
      chordHeldSince = null;
      chordFired = false;
    });

    // A pad already exposed at install lets grid-nav autofocus land before a
    // first press; a pad Chrome still hides is caught by gamepadconnected.
    if (hasUsablePad()) setModality("pad");

    const loop = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const t = performance.now();

      // While a game is running (or launching) the emulator owns the pad
      // directly. Translating presses into navigation here would, for
      // example, make B (or Circle / Nintendo-A, which share the standard
      // B index) quit the game. The exception is an open escapable overlay
      // (the player's exit dialog): translation resumes so the dialog is
      // navigable by pad, and closing it hands the pad back to the game.
      // rommking: a RomKing window in the background (another window or app
      // has focus, e.g. a game being played elsewhere) must not act on the
      // pad, and the user can turn pad navigation off. Presses are still
      // tracked, so a button held when focus comes back doesn't fire.
      const away = !document.hasFocus() || gamepadNavigation.value === false;
      const gameOwnsInput =
        away || (playingStore.playing && !hasOpenEscapable());
      // An open overlay owns action buttons even outside a game.
      const overlayOpen = hasOpenEscapable();
      // On the controller-test screen the built-in actions are muted so
      // every button can be pressed and inspected without side effects.
      const actionsDisabled = ACTIONS_DISABLED_PATHS.has(route.path);
      let chordHeld = false;

      for (const pad of pads) {
        // Skip disconnected phantom gamepads.
        if (!isUsablePad(pad)) continue;
        chordHeld ||= holdsExitChord(pad);
        const key = `${pad.index}:${pad.id}`;
        const st = (states[key] ||= {
          buttons: {},
          axes: { x: freshAxis(), y: freshAxis(), page: freshAxis() },
          pageLocked: false,
        });

        // Left stick → ArrowKey equivalents.
        const x = pad.axes[0] ?? 0;
        const y = pad.axes[1] ?? 0;
        tickAxis(st.axes.x, x, t, REPEAT_MS, (dir) => {
          onAnyInput();
          if (!gameOwnsInput && !actionsDisabled)
            dispatchKey(dir < 0 ? ARROWS.left : ARROWS.right);
        });
        tickAxis(st.axes.y, y, t, REPEAT_MS, (dir) => {
          onAnyInput();
          if (!gameOwnsInput && !actionsDisabled)
            dispatchKey(dir < 0 ? ARROWS.up : ARROWS.down);
        });

        // Standard right-stick vertical motion pages through long libraries.
        const pageAxis = pad.mapping === "standard" ? (pad.axes[3] ?? 0) : 0;
        const canPage = !gameOwnsInput && !overlayOpen && !actionsDisabled;
        if (Math.abs(pageAxis) < AXIS_THRESHOLD) st.pageLocked = false;
        else if (!canPage) st.pageLocked = true;
        tickAxis(st.axes.page, pageAxis, t, PAGE_REPEAT_MS, (dir) => {
          onAnyInput();
          if (canPage && !st.pageLocked) pageMove(dir);
        });

        // Buttons. Three tracks, evaluated in order:
        //   * BUTTON_MAP → synthetic keyboard event, with repeat cadence.
        //   * BUTTON_ACTIONS → one-shot callback, fires on press edge only.
        //   * Always: emit a `gamepad:buttondown` CustomEvent so views
        //     can opt into per-button bindings without needing to touch
        //     useGamepad (e.g. the Player view subscribes to Y to flip
        //     the saves/states tab).
        // A button can be in any combination; press-edge always emits the
        // CustomEvent regardless of built-in semantics.
        for (let i = 0; i < pad.buttons.length; i++) {
          const button = pad.buttons[i]!;
          const binding = BUTTON_MAP[i];
          const action = BUTTON_ACTIONS[i];
          const prev = (st.buttons[i] ||= { pressed: false, nextRepeatAt: 0 });
          if (button.pressed) {
            if (!prev.pressed) {
              // Before dispatching, so handlers focus with the pad's ring.
              onAnyInput();
              if (!gameOwnsInput) {
                const suppressed = overlayOpen && !OVERLAY_SAFE_BUTTONS.has(i);
                const pageTrigger = i === PAD_BUTTON.lt || i === PAD_BUTTON.rt;
                if (binding && !actionsDisabled) dispatchKey(binding);
                else if (
                  !actionsDisabled &&
                  !suppressed &&
                  (!pageTrigger || pad.mapping === "standard")
                )
                  action?.();
                // Fire the CustomEvent on every press edge so views can
                // bind to buttons we don't otherwise reserve.
                if (!suppressed) {
                  window.dispatchEvent(
                    new CustomEvent("gamepad:buttondown", {
                      detail: { index: i, name: BUTTON_NAMES[i] },
                    }),
                  );
                }
              }
              prev.pressed = true;
              prev.nextRepeatAt = t + INITIAL_DELAY_MS;
            } else if (
              !gameOwnsInput &&
              !actionsDisabled &&
              binding &&
              t >= prev.nextRepeatAt
            ) {
              // Only synthetic-key bindings repeat while held.
              dispatchKey(binding);
              prev.nextRepeatAt = t + REPEAT_MS;
            }
          } else {
            prev.pressed = false;
            prev.nextRepeatAt = 0;
          }
        }
      }

      // B is muted during play, so a long Select+Start hold is the pad's exit.
      if (!chordHeld) {
        chordHeldSince = null;
        chordFired = false;
      } else if (!gameOwnsInput || away) {
        chordHeldSince = null;
      } else if (!chordFired) {
        chordHeldSince ??= t;
        if (t - chordHeldSince >= EXIT_CHORD_HOLD_MS) {
          chordFired = true;
          window.dispatchEvent(new Event("gamepad:exitchord"));
        }
      }
    };

    usePadRafFn(loop);

    onBeforeUnmount(() => {
      installed = false;
    });
  }

  return { install };
}

function tickAxis(
  state: AxisState,
  value: number,
  now: number,
  repeatMs: number,
  fire: (direction: -1 | 1) => void,
) {
  if (Math.abs(value) < AXIS_THRESHOLD) {
    state.direction = 0;
    state.nextAt = 0;
    return;
  }
  const dir = value < 0 ? -1 : 1;
  if (state.direction !== dir) {
    state.direction = dir;
    fire(dir);
    state.nextAt = now + INITIAL_DELAY_MS;
  } else if (now >= state.nextAt) {
    fire(dir);
    state.nextAt = now + repeatMs;
  }
}
