import { describe, expect, it } from "vitest";
import { isRomHack } from "./romHack";

describe("isRomHack", () => {
  it("reads the hack release type", () => {
    expect(isRomHack({ release_types: ["hack", "color_patch"] })).toBe(true);
    expect(isRomHack({ release_types: ["homebrew"] })).toBe(false);
    expect(isRomHack({ release_types: null })).toBe(false);
    expect(isRomHack({})).toBe(false);
  });
});
