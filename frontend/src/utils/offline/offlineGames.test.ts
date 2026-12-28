import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  _reloadOfflineIndex,
  emulatorFiles,
  isDownloadedForOffline,
  offlineGames,
  removeOfflineGame,
  type OfflineGame,
} from "./offlineGames";

const auth = vi.hoisted(() => ({ userId: 1 as number | null }));
vi.mock("@/stores/auth", () => ({
  default: () => ({ user: auth.userId === null ? null : { id: auth.userId } }),
}));

const game = (
  romId: number,
  extra: Partial<OfflineGame> = {},
): OfflineGame => ({
  romId,
  userId: 1,
  name: `Game ${romId}`,
  platformSlug: "snes",
  platformName: "SNES",
  cover: null,
  bytes: 1024,
  urls: [`/api/roms/${romId}/content/game.zip`],
  core: "snes9x",
  savedAt: romId,
  ...extra,
});

function seed(games: OfflineGame[]) {
  localStorage.setItem("rommking:offline-games", JSON.stringify(games));
  _reloadOfflineIndex();
}

describe("emulatorFiles", () => {
  it("lists the loader, the core and the language EmulatorJS asks for", () => {
    const files = emulatorFiles("snes9x", "en-US", true);
    expect(files).toContain("/assets/emulatorjs/data/loader.js");
    expect(files).toContain("/assets/emulatorjs/data/cores/snes9x-wasm.data");
    expect(files).toContain(
      "/assets/emulatorjs/data/cores/reports/snes9x.json",
    );
    expect(files).toContain("/assets/emulatorjs/data/localization/en-US.json");
  });

  it("asks for the legacy core without WebGL 2", () => {
    expect(emulatorFiles("snes9x", "en-US", false)).toContain(
      "/assets/emulatorjs/data/cores/snes9x-legacy-wasm.data",
    );
  });
});

describe("offline index", () => {
  beforeEach(() => {
    auth.userId = 1;
    localStorage.clear();
    _reloadOfflineIndex();
  });

  it("lists the signed-in account's games, newest first", () => {
    seed([game(1), game(3), game(2, { userId: 2 })]);
    expect(offlineGames().map((g) => g.romId)).toEqual([3, 1]);
    expect(isDownloadedForOffline(2)).toBe(false);
    auth.userId = 2;
    expect(isDownloadedForOffline(2)).toBe(true);
  });

  it("survives a damaged index", () => {
    localStorage.setItem("rommking:offline-games", "{not json");
    _reloadOfflineIndex();
    expect(offlineGames()).toEqual([]);
  });

  it("removes a game from the list", async () => {
    seed([game(1), game(2)]);
    await removeOfflineGame(1);
    expect(offlineGames().map((g) => g.romId)).toEqual([2]);
    expect(
      JSON.parse(localStorage.getItem("rommking:offline-games") ?? "[]"),
    ).toHaveLength(1);
  });
});
