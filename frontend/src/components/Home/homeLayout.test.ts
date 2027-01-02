import { describe, expect, it } from "vitest";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import { pickTvSpotlight, resolveHomeLayout } from "./homeLayout";

describe("TV Home layout", () => {
  it("resolves a saved TV layout and keeps legacy defaults", () => {
    expect(resolveHomeLayout("tv", false)).toBe("tv");
    expect(resolveHomeLayout("unknown", true)).toBe("cinema");
    expect(resolveHomeLayout("unknown", false)).toBe("classic");
  });

  it("chooses the most recently played game without mutating the shelf", () => {
    const older = romFixture({
      id: 1,
      rom_user: romUserFixture({ last_played: "2026-12-25T12:00:00Z" }),
    });
    const newer = romFixture({
      id: 2,
      rom_user: romUserFixture({ last_played: "2026-12-31T12:00:00Z" }),
    });
    const shelf = [older, newer];
    expect(pickTvSpotlight(shelf, shelf)).toBe(newer);
    expect(shelf).toEqual([older, newer]);
  });

  it("falls back to a visible candidate or no spotlight", () => {
    const candidate = romFixture();
    expect(pickTvSpotlight([], [candidate])).toBe(candidate);
    expect(pickTvSpotlight([candidate], [])).toBeNull();
    expect(pickTvSpotlight([], [])).toBeNull();
  });
});
