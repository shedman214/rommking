import { describe, expect, it } from "vitest";
import { romFixture } from "@/utils/rom.fixtures";
import { createSteamShortcutManifest } from "./steamShortcut";

describe("Steam shortcut export", () => {
  const rom = romFixture({
    id: 7,
    name: "Chrono Trigger",
    platform_display_name: "SNES",
  });
  const origin = "https://romking.example";

  it("exports only the game name, platform and player URL", () => {
    expect(createSteamShortcutManifest(rom, "/rom/7/ejs", origin)).toEqual({
      version: 1,
      games: [
        {
          name: "Chrono Trigger",
          platform: "SNES",
          url: "https://romking.example/rom/7/ejs",
        },
      ],
    });
  });

  it("rejects external, non-player and credential-bearing addresses", () => {
    for (const path of [
      "https://other.example/rom/7/ejs",
      "/rom/7",
      "/rom/7/ejs?token=secret",
      "/rom/7/ejs#token",
    ]) {
      expect(() => createSteamShortcutManifest(rom, path, origin)).toThrow();
    }
  });
});
