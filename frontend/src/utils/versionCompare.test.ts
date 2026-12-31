import { describe, expect, it } from "vitest";
import type { GameVersion } from "@/services/api/versionCompare";
import {
  differingFields,
  VERSION_FIELDS,
  versionValue,
  type VersionText,
} from "@/utils/versionCompare";

const text: VersionText = {
  none: "—",
  yes: "Yes",
  no: "No",
  browser: "In the browser",
  stream: "By streaming",
  notPlayable: "Not playable here",
  hashMatch: "hash matches",
  achievements: (n) => `${n} achievements`,
  raSet: "Set available",
  bytes: (n) => `${n} B`,
  revision: (rev) => `Rev ${rev}`,
  date: (iso) => iso.slice(0, 10),
};

function version(overrides: Partial<GameVersion> = {}): GameVersion {
  return {
    rom_id: 1,
    name: "Metroid",
    file_name: "Metroid (USA).nes",
    relation: "this",
    platform_id: 1,
    platform_name: "NES",
    platform_slug: "nes",
    regions: ["USA"],
    languages: ["English"],
    revision: null,
    version: null,
    size_bytes: 131088,
    rating: 81.6,
    ra_id: null,
    ra_achievements: null,
    ra_hash_match: false,
    verified: false,
    play: "browser",
    is_main: false,
    last_played: null,
    ...overrides,
  };
}

describe("versionValue", () => {
  it("formats every field of a version", () => {
    const v = version({
      revision: "1",
      version: "v1.1",
      ra_id: 7,
      ra_achievements: 38,
      ra_hash_match: true,
      verified: true,
      last_played: "2026-12-30T20:00:00Z",
    });
    expect(VERSION_FIELDS.map((f) => versionValue(v, f, text))).toEqual([
      "NES",
      "USA",
      "English",
      "Rev 1 · v1.1",
      "131088 B",
      "82/100",
      "38 achievements · hash matches",
      "Yes",
      "In the browser",
      "2026-12-30",
    ]);
  });

  it("shows a dash for missing details and the right play mode", () => {
    const v = version({
      regions: [],
      languages: [],
      size_bytes: 0,
      rating: null,
      play: null,
    });
    expect(versionValue(v, "regions", text)).toBe("—");
    expect(versionValue(v, "languages", text)).toBe("—");
    expect(versionValue(v, "revision", text)).toBe("—");
    expect(versionValue(v, "size", text)).toBe("—");
    expect(versionValue(v, "rating", text)).toBe("—");
    expect(versionValue(v, "achievements", text)).toBe("—");
    expect(versionValue(v, "play", text)).toBe("Not playable here");
    expect(versionValue(version({ play: "stream" }), "play", text)).toBe(
      "By streaming",
    );
  });

  it("says a set exists when the achievement count is unknown", () => {
    expect(versionValue(version({ ra_id: 3 }), "achievements", text)).toBe(
      "Set available",
    );
  });
});

describe("differingFields", () => {
  it("lists only the fields that differ between versions", () => {
    const usa = version();
    const europe = version({
      rom_id: 2,
      regions: ["Europe"],
      languages: ["English", "French"],
    });
    expect(differingFields([usa, europe], text)).toEqual([
      "regions",
      "languages",
    ]);
  });

  it("is empty for a single version", () => {
    expect(differingFields([version()], text)).toEqual([]);
  });
});
