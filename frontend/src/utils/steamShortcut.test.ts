import { describe, expect, it } from "vitest";
import { romFixture } from "@/utils/rom.fixtures";
import {
  createBulkSteamShortcutManifest,
  createSteamShortcutManifest,
  preferredSteamBrowser,
  STEAM_SHORTCUT_LIMIT,
} from "./steamShortcut";

describe("Steam ROM Manager Manual parser export", () => {
  const rom = romFixture({
    id: 7,
    name: "Chrono Trigger",
    platform_display_name: "SNES",
  });
  const origin = "https://romking.example";

  it("exports the Manual parser array with separate launch options", () => {
    expect(createSteamShortcutManifest(rom, "/rom/7/ejs", origin)).toEqual([
      {
        title: "Chrono Trigger (SNES)",
        target:
          "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        startIn: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application",
        launchOptions:
          "--autoplay-policy=no-user-gesture-required --app=https://romking.example/rom/7/ejs?steam=1",
        appendArgsToExecutable: false,
      },
    ]);
  });

  it("selects standard Windows Chrome paths when requested", () => {
    expect(preferredSteamBrowser("Windows NT 10.0 Chrome/140.0")).toBe(
      "chrome",
    );
    expect(
      preferredSteamBrowser("Windows NT 10.0 Chrome/140.0 Edg/140.0"),
    ).toBe("edge");
    expect(
      createSteamShortcutManifest(rom, "/rom/7/ejs", origin, "chrome")[0]
        ?.target,
    ).toBe("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe");
  });

  it("selects Flatpak Chrome on desktop Linux, but not on Android", () => {
    expect(
      preferredSteamBrowser("Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0"),
    ).toBe("chrome-flatpak");
    expect(preferredSteamBrowser("SteamOS Chrome/140.0")).toBe(
      "chrome-flatpak",
    );
    expect(
      preferredSteamBrowser("Linux; Android 15; Mobile Chrome/140.0"),
    ).toBe("edge");
  });

  it("exports a Steam Deck shortcut with separate Flatpak arguments", () => {
    expect(
      createSteamShortcutManifest(rom, "/rom/7/ejs", origin, "chrome-flatpak"),
    ).toEqual([
      {
        title: "Chrono Trigger (SNES)",
        target: "/usr/bin/flatpak",
        startIn: "/usr/bin",
        launchOptions:
          "run com.google.Chrome --autoplay-policy=no-user-gesture-required --app=https://romking.example/rom/7/ejs?steam=1",
        appendArgsToExecutable: false,
      },
    ]);
  });

  it("exports multiple games and separates matching titles", () => {
    const other = romFixture({ ...rom, id: 8 });
    const result = createBulkSteamShortcutManifest(
      [
        { rom, path: "/rom/7/ejs" },
        { rom: other, path: "/rom/8/stream" },
      ],
      origin,
    );
    expect(result.map((game) => game.title)).toEqual([
      "Chrono Trigger (SNES) [7]",
      "Chrono Trigger (SNES) [8]",
    ]);
    expect(result.map((game) => game.launchOptions)).toEqual([
      "--autoplay-policy=no-user-gesture-required --app=https://romking.example/rom/7/ejs?steam=1",
      "--autoplay-policy=no-user-gesture-required --app=https://romking.example/rom/8/stream",
    ]);
  });

  it("rejects empty and oversized batches", () => {
    expect(() => createBulkSteamShortcutManifest([], origin)).toThrow();
    const entry = { rom, path: "/rom/7/ejs" };
    expect(() =>
      createBulkSteamShortcutManifest(
        Array.from({ length: STEAM_SHORTCUT_LIMIT + 1 }, () => entry),
        origin,
      ),
    ).toThrow();
  });

  it("rejects external, non-player and credential-bearing addresses", () => {
    for (const path of [
      "https://other.example/rom/7/ejs",
      "/rom/7",
      "/rom/7/ejs?token=secret",
      "/rom/7/ejs#token",
    ]) {
      expect(() => createSteamShortcutManifest(rom, path, origin)).toThrow();
      expect(() =>
        createSteamShortcutManifest(rom, path, origin, "chrome-flatpak"),
      ).toThrow();
    }
  });
});
