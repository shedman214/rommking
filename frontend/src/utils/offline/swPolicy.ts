// rommking: what the service worker does with each request, kept apart from
// the worker itself so the rules can be tested without one.
//
// The worker stays a pass-through for anyone who never downloads a game: it
// only keeps the page itself (index.html) for an offline start. Once a game is
// downloaded for offline play it also keeps the app's code and the answers the
// player needs, and serves the downloaded files when the server can't be reached.

/** Caches the worker owns. Bump a name to drop what an older worker kept. */
export const OFFLINE_CACHES = {
  /** index.html and the app's content-hashed code. */
  shell: "rk-shell-v1",
  /** API answers, read back only when the server can't be reached. */
  api: "rk-api-v1",
  /** Everything a downloaded game needs: its file, firmware, emulator, cover. */
  games: "rk-offline-games-v1",
} as const;

/** Set on an API answer that came from the cache instead of the server. */
export const OFFLINE_HEADER = "X-RK-Offline";

/** Messages the page sends the worker. */
export const SW_MESSAGES = {
  /** Offline games exist now (or not): start or stop keeping the app and API answers. */
  refresh: "rk-offline-refresh",
  /** Forget the signed-in account's API answers (sign out). */
  clearApi: "rk-offline-clear-api",
} as const;

export type OfflineRoute =
  "navigate" | "api" | "game-file" | "hashed-asset" | "downloaded-only" | null;

// Live connections and pages the worker must never answer: the stream boxes,
// sockets, netplay and the backend's internal locations.
const PASS_THROUGH_PREFIXES = [
  "/streaming",
  "/stream/",
  "/ws",
  "/netplay",
  "/socket.io",
  "/openapi.json",
  "/library/",
  "/cache/",
  "/decode",
  "/assets/easyrpg/games/",
];

// The container healthcheck, and endpoints whose answer is only true now.
const API_NEVER_CACHED = [
  /^\/api\/game-gifts(?:\/|$)/,
  /^\/api\/roms\/\d+\/(?:cheat-codes|cheat-catalog)\/?$/,
  /^\/api\/heartbeat\/live$/,
  /^\/api\/heartbeat\/metadata\//,
  /^\/api\/streaming\//,
  /^\/api\/stream\//,
  /^\/api\/tasks\//,
  /^\/api\/auth\//,
  /^\/api\/login/,
  /^\/api\/logout/,
];

const GAME_FILE = [
  /^\/api\/roms\/\d+\/content(\/|$)/,
  /^\/api\/firmware\/\d+\/content(\/|$)/,
];

// Vite's fingerprinted bundles directly under /assets (name-HASH.ext).
const HASHED_ASSET =
  /^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(js|mjs|css|woff2?|ttf|otf|eot|svg|png|webp|json|wasm)$/;

/**
 * Which rule a request falls under.
 *
 * Args:
 *   url: The request's URL.
 *   mode: The request's mode (`navigate` for a page load).
 *   method: The HTTP method.
 *   origin: The worker's own origin.
 */
export function routeFor(
  url: URL,
  mode: string,
  method: string,
  origin: string,
): OfflineRoute {
  if (method !== "GET" || url.origin !== origin) return null;
  const path = url.pathname;
  if (PASS_THROUGH_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return null;
  }
  if (path.startsWith("/api/")) {
    if (API_NEVER_CACHED.some((rule) => rule.test(path))) return null;
    if (GAME_FILE.some((rule) => rule.test(path))) return "game-file";
    return "api";
  }
  if (mode === "navigate") return "navigate";
  if (HASHED_ASSET.test(path)) return "hashed-asset";
  // The emulator and covers are served from a download, never kept on their own.
  if (
    path.startsWith("/assets/emulatorjs/") ||
    path.startsWith("/assets/logos/") ||
    path.startsWith("/assets/romm/resources/")
  ) {
    return "downloaded-only";
  }
  return null;
}

/** Whether an API answer is worth keeping for offline use. */
export function isCacheableApiResponse(
  status: number,
  contentType: string | null,
  contentLength: string | null,
  path: string,
): boolean {
  if (status !== 200) return false;
  const size = contentLength ? Number(contentLength) : 0;
  // Saves and states are the player's progress: kept up to a big state's size.
  if (/^\/api\/(saves|states)\/\d+\/content/.test(path)) {
    return size <= 96 * 1024 * 1024;
  }
  if (!contentType?.includes("application/json")) return false;
  return size <= 4 * 1024 * 1024;
}

/** The most API answers kept; the oldest go first. */
export const API_CACHE_LIMIT = 400;
