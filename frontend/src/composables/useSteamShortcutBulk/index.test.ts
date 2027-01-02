import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed } from "vue";
import type { SimpleRom } from "@/stores/roms";
import { romFixture } from "@/utils/rom.fixtures";
import { downloadSteamShortcutManifest } from "@/utils/steamShortcut";
import { useSteamShortcutBulk } from "./index";

const { allowed, connected } = vi.hoisted(() => ({
  allowed: { value: true },
  connected: { value: true },
}));

vi.mock("@/composables/useCan", () => ({ useCan: () => allowed }));
vi.mock("@/stores/heartbeat", () => ({
  default: () => ({
    get connected() {
      return connected.value;
    },
  }),
}));
vi.mock("@/composables/useCanPlay", () => ({
  useCanPlay: (getRom: () => SimpleRom | null) => ({
    canPlayEJS: computed(
      () => allowed.value && getRom()?.platform_slug === "snes",
    ),
    canPlayStream: computed(
      () => allowed.value && getRom()?.platform_slug === "ps2",
    ),
    canPlayJsDos: { value: false },
    canPlayPico8: { value: false },
    canPlayEasyRpg: { value: false },
    canPlayParchment: { value: false },
    canPlayRuffle: { value: false },
  }),
}));
vi.mock("@/utils/steamShortcut", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/steamShortcut")>()),
  downloadSteamShortcutManifest: vi.fn(),
}));

describe("bulk Steam shortcut export", () => {
  beforeEach(() => {
    allowed.value = true;
    connected.value = true;
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Windows NT 10.0");
  });

  const roms = [
    romFixture({ id: 1, has_file_on_disk: true, platform_slug: "snes" }),
    romFixture({ id: 2, has_file_on_disk: true, platform_slug: "ps2" }),
    romFixture({ id: 3, has_file_on_disk: false, platform_slug: "snes" }),
    romFixture({ id: 4, has_file_on_disk: true, platform_slug: "unknown" }),
  ];

  it("exports only playable games and reports missing and unsupported games", () => {
    const bulk = useSteamShortcutBulk(() => roms);
    expect(bulk.exportSelected()).toEqual({ exported: 2, skipped: 2 });
    expect(downloadSteamShortcutManifest).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          launchOptions: expect.stringMatching(
            /^--autoplay-policy=no-user-gesture-required --app=.+\/rom\/1\/ejs\?steam=1$/,
          ),
        }),
        expect.objectContaining({
          launchOptions: expect.stringMatching(
            /^--autoplay-policy=no-user-gesture-required --app=.+\/rom\/2\/stream$/,
          ),
        }),
      ],
      "romking-srm-selection.json",
    );
  });

  it("exports browser and streaming games for Steam Deck and Linux", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Linux x86_64 Chrome/140.0",
    );
    expect(useSteamShortcutBulk(() => roms).exportSelected()).toEqual({
      exported: 2,
      skipped: 2,
    });
    expect(downloadSteamShortcutManifest).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          target: "/usr/bin/flatpak",
          startIn: "/usr/bin",
          launchOptions: expect.stringMatching(
            /^run com\.google\.Chrome --autoplay-policy=no-user-gesture-required --app=.+\/rom\/1\/ejs\?steam=1$/,
          ),
        }),
        expect.objectContaining({
          target: "/usr/bin/flatpak",
          launchOptions: expect.stringMatching(
            /^run com\.google\.Chrome --autoplay-policy=no-user-gesture-required --app=.+\/rom\/2\/stream$/,
          ),
        }),
      ],
      "romking-srm-selection.json",
    );
  });

  it("does not export without play grants or launch offline streams", () => {
    allowed.value = false;
    expect(useSteamShortcutBulk(() => roms).exportSelected()).toEqual({
      exported: 0,
      skipped: 4,
    });
    expect(downloadSteamShortcutManifest).not.toHaveBeenCalled();
    allowed.value = true;
    connected.value = false;
    expect(useSteamShortcutBulk(() => roms).exportSelected()).toEqual({
      exported: 1,
      skipped: 3,
    });
  });
});
