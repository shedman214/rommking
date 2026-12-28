import { beforeEach, describe, expect, it, vi } from "vitest";
import { gameLayoutKey, useControllerLayouts } from "./index";

const { remaps } = vi.hoisted(() => ({ remaps: { value: "{}" } }));
vi.mock("@/composables/useUISettings", () => ({
  useUISettings: () => ({ controllerRemaps: remaps }),
}));

describe("useControllerLayouts", () => {
  beforeEach(() => {
    remaps.value = "{}";
  });

  it("saves a game layout under rom:<id> next to platform layouts", () => {
    remaps.value = JSON.stringify({ snes: { a: "b", b: "a" } });
    const l = useControllerLayouts();
    l.setTarget(gameLayoutKey(7), "x", "y");
    expect(JSON.parse(remaps.value)).toEqual({
      snes: { a: "b", b: "a" },
      "rom:7": { x: "y" },
    });
    expect(l.platformsWithLayout()).toEqual(["snes"]);
  });

  it("drops a layout once every button is back to itself", () => {
    const l = useControllerLayouts();
    l.setTarget("n64", "a", "b");
    l.setTarget("n64", "a", "a");
    expect(JSON.parse(remaps.value)).toEqual({});
    expect(l.has("n64")).toBe(false);
  });

  it("seeds a game layout from its platform only when it has none", () => {
    remaps.value = JSON.stringify({ gba: { a: "b" } });
    const l = useControllerLayouts();
    l.seed("rom:3", "gba");
    expect(l.layout("rom:3")).toEqual({ a: "b" });
    l.setTarget("rom:3", "l", "r");
    l.seed("rom:3", "gba");
    expect(l.layout("rom:3")).toEqual({ a: "b", l: "r" });
  });

  it("treats a broken setting as no layouts", () => {
    remaps.value = "not json";
    const l = useControllerLayouts();
    expect(l.target("snes", "a")).toBe("a");
  });
});
