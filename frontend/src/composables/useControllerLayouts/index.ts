// useControllerLayouts (rommking): the player's saved button layouts for
// streamed RetroArch games, kept in the `controllerRemaps` UI setting as JSON.
// Keys are a platform slug ("snes") or "rom:<id>" for one game; the streaming
// backend (webstation._player_remap) uses the game's layout first, then the
// platform's. Each layout maps a RetroPad button to the button it sends.
import { useUISettings } from "@/composables/useUISettings";

export const LAYOUT_BUTTONS = [
  "a",
  "b",
  "x",
  "y",
  "l",
  "r",
  "l2",
  "r2",
  "start",
  "select",
] as const;
export type LayoutButton = (typeof LAYOUT_BUTTONS)[number];
export type Layout = Partial<Record<LayoutButton, LayoutButton>>;
export type Layouts = Record<string, Layout>;

export const BUTTON_LABEL: Record<LayoutButton, string> = {
  a: "A",
  b: "B",
  x: "X",
  y: "Y",
  l: "L",
  r: "R",
  l2: "L2",
  r2: "R2",
  start: "Start",
  select: "Select",
};

export const gameLayoutKey = (romId: number) => `rom:${romId}`;

export function useControllerLayouts() {
  const { controllerRemaps } = useUISettings();

  function read(): Layouts {
    try {
      const v = JSON.parse(String(controllerRemaps.value || "{}"));
      return v && typeof v === "object" ? (v as Layouts) : {};
    } catch {
      return {};
    }
  }

  function write(layouts: Layouts) {
    // Drop empty layouts so the setting stays small.
    for (const k of Object.keys(layouts)) {
      if (!Object.keys(layouts[k] ?? {}).length) delete layouts[k];
    }
    controllerRemaps.value = JSON.stringify(layouts);
  }

  function layout(key: string): Layout {
    return read()[key] ?? {};
  }

  function has(key: string): boolean {
    return Object.keys(layout(key)).length > 0;
  }

  function target(key: string, btn: LayoutButton): LayoutButton {
    return layout(key)[btn] ?? btn;
  }

  function setTarget(key: string, btn: LayoutButton, value: LayoutButton) {
    const layouts = read();
    const next = { ...(layouts[key] ?? {}) };
    if (value === btn) delete next[btn];
    else next[btn] = value;
    layouts[key] = next;
    write(layouts);
  }

  function swapAB(key: string) {
    const layouts = read();
    layouts[key] = { ...(layouts[key] ?? {}), a: "b", b: "a" };
    write(layouts);
  }

  function reset(key: string) {
    const layouts = read();
    delete layouts[key];
    write(layouts);
  }

  /** Start a game's layout from another one (its platform's), if it has none yet. */
  function seed(key: string, from: string) {
    const layouts = read();
    if (Object.keys(layouts[key] ?? {}).length) return;
    const base = layouts[from];
    if (!base || !Object.keys(base).length) return;
    layouts[key] = { ...base };
    write(layouts);
  }

  /** Platform slugs with a saved layout (game layouts left out). */
  function platformsWithLayout(): string[] {
    return Object.keys(read()).filter((k) => !k.startsWith("rom:"));
  }

  return {
    layout,
    has,
    target,
    setTarget,
    swapAB,
    reset,
    seed,
    platformsWithLayout,
  };
}
