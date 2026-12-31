import { describe, expect, it } from "vitest";
import { exportSmartPreset, importSmartPreset } from "./smartCollectionPreset";

describe("smart collection presets", () => {
  const source = [{ id: 12, fs_slug: "snes" }];
  const destination = [{ id: 91, fs_slug: "snes" }];
  it("round trips filter logic and remaps platforms", () => {
    const text = exportSmartPreset(
      "Co-op",
      {
        platform_ids: [12],
        platforms_logic: "none",
        game_modes: ["Co-operative"],
        has_ra: false,
        release_year_min: 1990,
      },
      source,
    );
    expect(text).not.toContain("platform_ids");
    expect(importSmartPreset(text, destination)).toEqual({
      name: "Co-op",
      filter_criteria: {
        platform_ids: [91],
        platforms_logic: "none",
        game_modes: ["Co-operative"],
        has_ra: false,
        release_year_min: 1990,
      },
    });
    expect(() => importSmartPreset(text, [])).toThrow();
  });
  it.each([
    { collection_id: 1 },
    { virtual_collection_id: "genre:Action" },
    { rom_ids: [7] },
    { owner_id: 1 },
    { genres: [] },
    { release_year_min: 2020, release_year_max: 1990 },
    { has_ra: "true" },
    { __proto__: null },
  ])("rejects unsupported or invalid rules: %j", (criteria) => {
    expect(() => exportSmartPreset("Test", criteria, source)).toThrow();
  });
  it("refuses unknown import fields, unsafe keys, and oversized recipes", () => {
    const text = exportSmartPreset("Test", { has_ra: true }, source);
    expect(() =>
      importSmartPreset(text.replace('"version": 1', '"version": 2'), source),
    ).toThrow();
    expect(() =>
      importSmartPreset(
        text.replace('"has_ra": true', '"__proto__": {"has_ra": true}'),
        source,
      ),
    ).toThrow();
    expect(() => importSmartPreset(text + " ".repeat(32769), source)).toThrow();
  });
});
