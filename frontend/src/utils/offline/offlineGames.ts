// rommking: games downloaded to this device for offline play.
//
// A download keeps, in the worker's games cache, every file the in-browser
// player fetches to boot the game: the game file itself (the disc the player
// would pick), the platform's firmware, the emulator and its core, and the
// cover. It also asks the server once for the answers the player reads on
// launch while the worker is keeping API answers, so they are there offline.
import { ref } from "vue";
import i18n from "@/locales";
import configApi from "@/services/api/config";
import firmwareApi from "@/services/api/firmware";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import storeConfig from "@/stores/config";
import storeHeartbeat from "@/stores/heartbeat";
import type { DetailedRom } from "@/stores/roms";
import { areThreadsRequiredForEJSCore, getSupportedEJSCores } from "@/utils";
import { getDownloadPath } from "@/utils/downloadPath";
import {
  bootFileIds,
  bootableFiles,
  resolveRememberedDisc,
} from "@/utils/playerDisc";
import { resolveRememberedCore } from "@/views/Player/coreStorage";
import {
  offlineSupported,
  refreshOfflineWorker,
  refreshOfflineWorkerAndWait,
  workerControlling,
} from "./serviceWorker";
import { OFFLINE_CACHES } from "./swPolicy";

export interface OfflineGame {
  romId: number;
  /** The account that downloaded it: one device can be shared. */
  userId: number | null;
  name: string;
  platformSlug: string;
  platformName: string;
  cover: string | null;
  /** Bytes kept for this game alone (shared emulator files not counted). */
  bytes: number;
  /** Every URL kept for it, the shared ones included. */
  urls: string[];
  core: string;
  savedAt: number;
}

const INDEX_KEY = "rommking:offline-games";
const EJS_DATA = "/assets/emulatorjs/data";

function readIndex(): OfflineGame[] {
  try {
    // The index is per device on purpose: the downloaded files are too. Each
    // entry carries the account that made it, and lists filter by it.
    // eslint-disable-next-line romm/no-unscoped-local-storage
    const parsed: unknown = JSON.parse(localStorage.getItem(INDEX_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as OfflineGame[]) : [];
  } catch {
    return [];
  }
}

/** Reactive list of this device's downloads, for every account. */
const allGames = ref<OfflineGame[]>(readIndex());

/** Downloads in progress in this tab: rom id to percent done. */
export const offlineDownloads = ref<Record<number, number>>({});

function writeIndex(games: OfflineGame[]): void {
  // eslint-disable-next-line romm/no-unscoped-local-storage
  localStorage.setItem(INDEX_KEY, JSON.stringify(games));
  allGames.value = games;
}

if (typeof window !== "undefined") {
  // Another tab downloading or removing a game.
  window.addEventListener("storage", (event) => {
    if (event.key === INDEX_KEY) allGames.value = readIndex();
  });
}

function currentUserId(): number | null {
  return storeAuth().user?.id ?? null;
}

/** The signed-in account's downloads, newest first. */
export function offlineGames(): OfflineGame[] {
  const userId = currentUserId();
  return allGames.value
    .filter((game) => game.userId === userId)
    .sort((a, b) => b.savedAt - a.savedAt);
}

export function isDownloadedForOffline(romId: number): boolean {
  const userId = currentUserId();
  return allGames.value.some(
    (game) => game.romId === romId && game.userId === userId,
  );
}

/** The emulator files a core needs, as EmulatorJS 4.2.3 asks for them. */
/** The player's boot screen picture. */
const BOOT_LOGO = "/assets/logos/romm_logo_xbox_one_circle_boot.svg";

/** A core's file, as EmulatorJS 4.2.3 names it. */
export function emulatorCore(core: string, webgl2: boolean): string {
  const variant =
    (areThreadsRequiredForEJSCore(core) ? "-thread" : "") +
    (webgl2 ? "" : "-legacy");
  return `${EJS_DATA}/cores/${core}${variant}-wasm.data`;
}

export function emulatorFiles(
  core: string,
  language: string,
  webgl2: boolean,
): string[] {
  return [
    `${EJS_DATA}/loader.js`,
    `${EJS_DATA}/emulator.min.js`,
    `${EJS_DATA}/emulator.min.css`,
    `${EJS_DATA}/version.json`,
    `${EJS_DATA}/compression/extract7z.js`,
    `${EJS_DATA}/compression/extractzip.js`,
    `${EJS_DATA}/compression/libunrar.js`,
    `${EJS_DATA}/compression/libunrar.wasm`,
    `${EJS_DATA}/cores/reports/${core}.json`,
    emulatorCore(core, webgl2),
    `${EJS_DATA}/localization/${language}.json`,
  ];
}

function hasWebgl2(): boolean {
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
}

/** The core the player would boot this game with. */
export function offlineCore(rom: DetailedRom): string | null {
  const heartbeat = storeHeartbeat();
  const config = storeConfig();
  const cores = getSupportedEJSCores(
    rom.platform_slug,
    heartbeat.value.EMULATION,
    config.config.EJS_NETPLAY_ENABLED,
  );
  return resolveRememberedCore(
    rom.id,
    rom.platform_slug,
    cores,
    config.getEJSDefaultCore(rom.platform_slug),
  );
}

/** The game file URL the player requests for the disc it would pick. */
export function offlineGameUrl(rom: DetailedRom): string {
  const files = rom.files ?? [];
  const disc = resolveRememberedDisc(rom.id, bootableFiles(files));
  return getDownloadPath({
    rom,
    fileIDs: bootFileIds(disc, files),
    purpose: "play",
  });
}

export type OfflineDownloadReason =
  "unsupported" | "no-core" | "no-space" | "failed";

export class OfflineDownloadError extends Error {
  readonly reason: OfflineDownloadReason;

  constructor(message: string, reason: OfflineDownloadReason) {
    super(message);
    this.reason = reason;
  }
}

export interface DownloadProgress {
  done: number;
  total: number;
  /** Bytes received so far. */
  bytes: number;
}

async function keep(
  cache: Cache,
  url: string,
  required: boolean,
): Promise<number> {
  const absolute = new URL(url, window.location.origin).href;
  const kept = await cache.match(absolute);
  if (kept) return Number(kept.headers.get("content-length") ?? 0);
  const response = await fetch(absolute, { credentials: "same-origin" });
  if (!response.ok) {
    if (required) {
      throw new OfflineDownloadError(
        `${url} answered ${response.status}`,
        "failed",
      );
    }
    return 0;
  }
  const blob = await response.blob();
  const headers = new Headers(response.headers);
  headers.set("content-length", String(blob.size));
  try {
    await cache.put(
      absolute,
      new Response(blob, {
        status: 200,
        statusText: "OK",
        headers,
      }),
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "QuotaExceededError") {
      throw new OfflineDownloadError("Not enough space", "no-space");
    }
    throw error;
  }
  return blob.size;
}

/**
 * Downloads a game and everything its player needs.
 *
 * Args:
 *   rom: The game, as its details page holds it.
 *   onProgress: Called after each file.
 *
 * Returns:
 *   The new entry in the list of downloads.
 */
export async function downloadForOffline(
  rom: DetailedRom,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<OfflineGame> {
  if (!offlineSupported()) {
    throw new OfflineDownloadError(
      "Offline play is not supported",
      "unsupported",
    );
  }
  const core = offlineCore(rom);
  if (!core) {
    throw new OfflineDownloadError("No in-browser emulator", "no-core");
  }
  // Ask the browser not to clear the games when the device runs low.
  void navigator.storage?.persist?.().catch(() => false);

  offlineDownloads.value = { ...offlineDownloads.value, [rom.id]: 0 };
  try {
    return await download(rom, core, (progress) => {
      offlineDownloads.value = {
        ...offlineDownloads.value,
        [rom.id]: Math.floor((progress.done / progress.total) * 100),
      };
      onProgress?.(progress);
    });
  } finally {
    const { [rom.id]: _, ...rest } = offlineDownloads.value;
    offlineDownloads.value = rest;
  }
}

async function download(
  rom: DetailedRom,
  core: string,
  onProgress: (progress: DownloadProgress) => void,
): Promise<OfflineGame> {
  const cache = await caches.open(OFFLINE_CACHES.games);
  const firmware = (
    await firmwareApi.getFirmware({
      platformId: rom.platform_id,
      missing: false,
    })
  ).data;
  const language = String(i18n.global.locale.value ?? "en_US").replace(
    "_",
    "-",
  );

  const gameUrl = offlineGameUrl(rom);
  const webgl2 = hasWebgl2();
  const preferredCore = emulatorCore(core, webgl2);
  const own = [
    gameUrl,
    ...(rom.path_cover_large ? [rom.path_cover_large] : []),
    ...(rom.path_cover_small ? [rom.path_cover_small] : []),
  ];
  const shared = [
    ...firmware.map((f) => `/api/firmware/${f.id}/content/${f.file_name}`),
    ...emulatorFiles(core, language, webgl2),
    // EmulatorJS decides between the WebGL 2 and legacy builds by itself, and
    // not always as we would: both are kept so either boots offline.
    emulatorCore(core, !webgl2),
    BOOT_LOGO,
  ];
  const urls = [...own, ...shared];
  const progress: DownloadProgress = {
    done: 0,
    total: urls.length + 1,
    bytes: 0,
  };
  let ownBytes = 0;

  try {
    return await keepAll();
  } catch (error) {
    // A half-kept game is no use offline: drop what arrived and nothing else uses.
    const stillUsed = new Set(
      allGames.value
        .filter((game) => game.romId !== rom.id)
        .flatMap((game) => game.urls),
    );
    await Promise.all(
      urls
        .filter((url) => !stillUsed.has(url))
        .map((url) =>
          cache
            .delete(new URL(url, window.location.origin).href)
            .catch(() => false),
        ),
    );
    refreshOfflineWorker();
    throw error;
  }

  async function keepAll(): Promise<OfflineGame> {
    // The game first: it is the big one, and nothing else matters without it.
    const gameBytes = await keep(cache, gameUrl, true);
    ownBytes += gameBytes;
    progress.bytes += gameBytes;
    progress.done += 1;
    onProgress({ ...progress });

    // A game is kept now, so the worker starts keeping the app and API answers.
    if (await workerControlling()) {
      refreshOfflineWorker();
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    for (const url of urls.slice(1)) {
      const required = url === preferredCore || url.endsWith("loader.js");
      const size = await keep(cache, url, required);
      if (own.includes(url)) ownBytes += size;
      progress.bytes += size;
      progress.done += 1;
      onProgress({ ...progress });
    }

    // The answers the app and player read on launch, kept by the worker.
    await Promise.allSettled([
      storeHeartbeat().fetchHeartbeat(),
      storeAuth().fetchCurrentUser(),
      storeConfig().fetchConfig(),
      romApi.getRom({ romId: rom.id }),
      firmwareApi.getFirmware({ platformId: rom.platform_id, missing: false }),
      configApi.getShaders(),
    ]);
    // The app's own code, so the Downloaded games page and player open offline.
    await refreshOfflineWorkerAndWait();
    progress.done += 1;
    onProgress({ ...progress });

    const entry: OfflineGame = {
      romId: rom.id,
      userId: currentUserId(),
      name: rom.name ?? rom.fs_name_no_ext,
      platformSlug: rom.platform_slug,
      platformName: rom.platform_display_name ?? rom.platform_slug,
      cover: rom.path_cover_large ?? rom.path_cover_small ?? null,
      bytes: ownBytes,
      urls,
      core,
      savedAt: Date.now(),
    };
    writeIndex([
      ...allGames.value.filter(
        (game) => !(game.romId === rom.id && game.userId === entry.userId),
      ),
      entry,
    ]);
    refreshOfflineWorker();
    return entry;
  }
}

/** Removes a download, keeping files another download still uses. */
export async function removeOfflineGame(romId: number): Promise<void> {
  const userId = currentUserId();
  const gone = allGames.value.find(
    (game) => game.romId === romId && game.userId === userId,
  );
  if (!gone) return;
  const rest = allGames.value.filter((game) => game !== gone);
  const stillUsed = new Set(rest.flatMap((game) => game.urls));
  if (offlineSupported() && (await caches.has(OFFLINE_CACHES.games))) {
    const cache = await caches.open(OFFLINE_CACHES.games);
    await Promise.all(
      gone.urls
        .filter((url) => !stillUsed.has(url))
        .map((url) => cache.delete(new URL(url, window.location.origin).href)),
    );
  }
  writeIndex(rest);
  refreshOfflineWorker();
}

/** How much this site may store and has stored, when the browser says. */
export async function storageEstimate(): Promise<{
  usage: number;
  quota: number;
} | null> {
  const estimate = await navigator.storage?.estimate?.().catch(() => null);
  if (!estimate?.quota) return null;
  return { usage: estimate.usage ?? 0, quota: estimate.quota };
}

/** For tests: forget the in-memory list. */
export function _reloadOfflineIndex(): void {
  allGames.value = readIndex();
}
