import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { romFixture } from "@/utils/rom.fixtures";
import GameActionsList from "./GameActionsList.vue";

vi.mock("vue-i18n");

const steamDesktop = ref(true);
vi.mock("@/composables/useSteamExportDesktop", () => ({
  useSteamExportDesktop: () => steamDesktop,
}));

type Flags = {
  canPlayInBrowser: boolean;
  canPlayStream: boolean;
  canPlayInApp: boolean;
  canShareQR: boolean;
  canOpenInFlashpoint: boolean;
  canOpenInSteam: boolean;
  canExportSteamShortcut: boolean;
  canManageCollections: boolean;
  canRemoveFromContinuePlaying: boolean;
  canMatch: boolean;
  canRefresh: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canJoinStream: boolean;
  canDownload: boolean;
  canInstallOnDevice: boolean;
  canDownloadOffline: boolean;
  isOfflineReady: boolean;
};

// Not flags: the Join and Stream items render these labels verbatim, so they
// are held apart from the booleans rather than squeezed into them. How the
// labels themselves are chosen is useGameActions' own test.
let joinActionLabel = "";
let streamActionLabel = "";

const flags: Flags = {
  canPlayInBrowser: true,
  canPlayStream: false,
  canPlayInApp: false,
  canDownload: true,
  canShareQR: false,
  canOpenInFlashpoint: false,
  canOpenInSteam: false,
  canExportSteamShortcut: false,
  canManageCollections: true,
  canRemoveFromContinuePlaying: false,
  canMatch: true,
  canRefresh: true,
  canEdit: true,
  canDelete: true,
  canJoinStream: false,
  canInstallOnDevice: false,
  canDownloadOffline: false,
  isOfflineReady: false,
};
let offlineProgress: number | null = null;

vi.mock("@/composables/useGameActions", () => ({
  useGameActions: () =>
    new Proxy(
      {},
      {
        get(_target, prop: string) {
          if (prop in flags) {
            return {
              get value() {
                return flags[prop as keyof Flags];
              },
            };
          }
          if (prop === "isFavorited") return { value: false };
          if (prop === "offlineProgress") return { value: offlineProgress };
          if (prop === "downloadFormats") return { value: [] };
          if (prop === "joinActionLabel") return { value: joinActionLabel };
          if (prop === "streamActionLabel") return { value: streamActionLabel };
          return vi.fn();
        },
      },
    ),
}));

const RMenuItem = {
  props: ["label"],
  template: `<li class="item">{{ label }}</li>`,
};
const RDivider = { template: `<hr class="divider" />` };

function mountList(
  overrides: Partial<Flags> = {},
  joinLabel = "rom.join-session",
  streamLabel = "rom.stream",
) {
  Object.assign(flags, overrides);
  joinActionLabel = joinLabel;
  streamActionLabel = streamLabel;
  return mount(GameActionsList, {
    props: { rom: romFixture({ id: 1 }) },
    global: { stubs: { RMenuItem, RDivider } },
  });
}

function labels(wrapper: ReturnType<typeof mountList>) {
  return wrapper.findAll(".item").map((w) => w.text());
}

describe("GameActionsList: permission gating", () => {
  it("offers the write and destructive actions to a user who holds them", () => {
    const wrapper = mountList({
      canMatch: true,
      canRefresh: true,
      canEdit: true,
      canDelete: true,
    });
    expect(labels(wrapper)).toEqual(
      expect.arrayContaining([
        "rom.match-rom",
        "rom.refresh-metadata",
        "rom.refresh-files",
        "common.edit",
        "common.delete",
      ]),
    );
  });

  it("hides them (and their dividers) from a read-only user", () => {
    const wrapper = mountList({
      canMatch: false,
      canRefresh: false,
      canEdit: false,
      canDelete: false,
    });
    const shown = labels(wrapper);
    expect(shown).not.toContain("rom.match-rom");
    expect(shown).not.toContain("rom.refresh-metadata");
    expect(shown).not.toContain("rom.refresh-files");
    expect(shown).not.toContain("common.edit");
    expect(shown).not.toContain("common.delete");
    // Only the divider between the primary and per-user groups survives.
    expect(wrapper.findAll(".divider")).toHaveLength(1);
    // Read-only users keep the actions they can actually perform.
    expect(shown).toContain("rom.download");
    expect(shown).toContain("rom.add-to-favorites");
  });

  it("drops the download actions when no file backs the rom", () => {
    const wrapper = mountList({ canDownload: false });
    const shown = labels(wrapper);
    expect(shown).not.toContain("rom.download");
    expect(shown).not.toContain("rom.copy-link");
  });

  it("keeps the metadata divider when only some metadata actions are held", () => {
    const wrapper = mountList({
      canMatch: false,
      canRefresh: false,
      canEdit: true,
      canDelete: false,
    });
    expect(labels(wrapper)).toContain("common.edit");
    expect(wrapper.findAll(".divider")).toHaveLength(2);
  });

  it("starts with no divider when there are no primary actions", () => {
    const wrapper = mountList({
      canPlayInBrowser: false,
      canDownload: false,
      canEdit: true,
      canDelete: false,
    });
    expect(wrapper.find(".item, .divider").classes()).toContain("item");
    expect(wrapper.findAll(".divider")).toHaveLength(1);
    mountList({ canPlayInBrowser: true, canDownload: true });
  });
});

describe("GameActionsList: playing", () => {
  it("offers each way to play the caller is allowed", () => {
    const wrapper = mountList({ canPlayInBrowser: true, canPlayStream: true });
    const shown = labels(wrapper);
    // rommking: one Play entry; it streams when the platform can.
    expect(shown.filter((l) => l === "rom.play")).toHaveLength(1);
    expect(shown).not.toContain("rom.stream");
  });

  it("renders the stream label the composable resolved", () => {
    const wrapper = mountList(
      { canPlayInBrowser: false, canPlayStream: true },
      "rom.join-session",
      "rom.stream-on",
    );
    const shown = labels(wrapper);
    // rommking: the single Play entry covers stream-only games too.
    expect(shown).toContain("rom.play");
    expect(shown).not.toContain("rom.stream-on");
  });

  it("offers neither when the ROM cannot be played", () => {
    const shown = labels(
      mountList({ canPlayInBrowser: false, canPlayStream: false }),
    );
    expect(shown).not.toContain("rom.play");
    expect(shown).not.toContain("rom.stream");
    expect(shown).not.toContain("rom.stream-on");
  });
});

describe("GameActionsList: installing on a device", () => {
  it("offers the install when the rom can be pushed", () => {
    const shown = labels(mountList({ canInstallOnDevice: true }));
    expect(shown).toContain("rom.install-on-device");
  });

  it("hides it otherwise", () => {
    const shown = labels(mountList({ canInstallOnDevice: false }));
    expect(shown).not.toContain("rom.install-on-device");
  });
});

describe("GameActionsList: playing in an installed app", () => {
  it("follows the composable's gate", () => {
    expect(labels(mountList({ canPlayInApp: true }))).toContain(
      "rom.open-in-app",
    );
    expect(labels(mountList({ canPlayInApp: false }))).not.toContain(
      "rom.open-in-app",
    );
  });
});

describe("GameActionsList: opening in Steam", () => {
  it("offers it for a rom matched to a Steam app", () => {
    const shown = labels(mountList({ canOpenInSteam: true }));
    expect(shown).toContain("rom.open-in-steam");
  });

  it("hides it otherwise", () => {
    const shown = labels(mountList({ canOpenInSteam: false }));
    expect(shown).not.toContain("rom.open-in-steam");
  });

  it("closes the primary group with a divider when it is the only launch", () => {
    const wrapper = mountList({
      canPlayInBrowser: false,
      canPlayStream: false,
      canDownload: false,
      canOpenInSteam: true,
    });
    const nodes = wrapper.findAll(".item, .divider");
    const steamAt = nodes.findIndex((n) => n.text() === "rom.open-in-steam");
    expect(steamAt).toBe(0);
    expect(nodes[steamAt + 1]?.classes()).toContain("divider");
    mountList({
      canPlayInBrowser: true,
      canDownload: true,
      canOpenInSteam: false,
    });
  });
});

describe("GameActionsList: joining someone else's session", () => {
  it("renders the join label the composable resolved", () => {
    const wrapper = mountList({ canJoinStream: true }, "rom.join-session-of");
    expect(labels(wrapper)).toContain("rom.join-session-of");
  });

  it("offers nothing to join when no session is open", () => {
    const shown = labels(mountList({ canJoinStream: false }, "ana"));
    expect(shown).not.toContain("rom.join-session");
    expect(shown).not.toContain("rom.join-session-of");
  });
});

// rommking: offline play.
describe("GameActionsList: offline play", () => {
  afterEach(() => {
    offlineProgress = null;
    Object.assign(flags, { canDownloadOffline: false, isOfflineReady: false });
  });

  it("offers the download when the game can go offline", () => {
    const shown = labels(mountList({ canDownloadOffline: true }));
    expect(shown).toContain("rom.offline-download");
    expect(shown).not.toContain("rom.offline-remove");
  });

  it("offers removal once the game is downloaded", () => {
    const shown = labels(
      mountList({ canDownloadOffline: true, isOfflineReady: true }),
    );
    expect(shown).toContain("rom.offline-remove");
    expect(shown).not.toContain("rom.offline-download");
  });

  it("shows the progress while downloading", () => {
    offlineProgress = 40;
    const shown = labels(mountList({ canDownloadOffline: true }));
    expect(shown).toContain('rom.offline-downloading-progress:{"percent":40}');
    expect(shown).not.toContain("rom.offline-download");
  });

  it("offers nothing when the game can't go offline", () => {
    const shown = labels(mountList());
    expect(shown.some((label) => label.startsWith("rom.offline"))).toBe(false);
  });
});

describe("GameActionsList: Steam shortcuts", () => {
  it("hides the export on phones and tablets", () => {
    steamDesktop.value = false;
    try {
      expect(labels(mountList({ canExportSteamShortcut: true }))).not.toContain(
        "rom.export-steam-shortcut",
      );
    } finally {
      steamDesktop.value = true;
      flags.canExportSteamShortcut = false;
    }
  });

  it("offers a shortcut even without a matched Steam game", () => {
    const wrapper = mountList({
      canOpenInSteam: false,
      canExportSteamShortcut: true,
    });
    expect(labels(wrapper)).toContain("rom.export-steam-shortcut");
    expect(labels(wrapper)).not.toContain("rom.open-in-steam");
    flags.canExportSteamShortcut = false;
  });
});
