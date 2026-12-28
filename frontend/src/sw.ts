// rommking: the offline service worker. See utils/offline/swPolicy.ts for what
// it does with each request; this file only carries those rules out.
//
// Written against minimal local types: the app compiles with the DOM library,
// which has no service worker globals.
import {
  API_CACHE_LIMIT,
  OFFLINE_CACHES,
  OFFLINE_HEADER,
  SW_MESSAGES,
  isCacheableApiResponse,
  routeFor,
} from "./utils/offline/swPolicy";

interface ExtendableEventLike extends Event {
  waitUntil(promise: Promise<unknown>): void;
}
interface FetchEventLike extends ExtendableEventLike {
  request: Request;
  respondWith(response: Promise<Response> | Response): void;
}
interface MessageEventLike extends ExtendableEventLike {
  data: unknown;
  ports: ReadonlyArray<MessagePort>;
}
interface WorkerScope {
  location: Location;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(
    type: "install" | "activate",
    listener: (event: ExtendableEventLike) => void,
  ): void;
  addEventListener(
    type: "fetch",
    listener: (event: FetchEventLike) => void,
  ): void;
  addEventListener(
    type: "message",
    listener: (event: MessageEventLike) => void,
  ): void;
}

const worker = self as unknown as WorkerScope;
// Filled in by vite-plugin-pwa at build time: index.html and the app's bundles.
const MANIFEST = (
  self as unknown as {
    __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  }
).__WB_MANIFEST;

const ORIGIN = worker.location.origin;
const INDEX = "/index.html";
// A page load waits this long for the server before the kept page is shown.
const NAVIGATE_TIMEOUT_MS = 4000;
// An API call waits this long before a kept answer is used instead.
const API_TIMEOUT_MS = 6000;

const manifestUrls = (): string[] =>
  MANIFEST.map((entry) => new URL(entry.url, ORIGIN).pathname);

// Whether any game is downloaded: only then are the app and API answers kept.
let offlineInUse: boolean | null = null;
async function hasOfflineGames(): Promise<boolean> {
  if (offlineInUse !== null) return offlineInUse;
  if (!(await caches.has(OFFLINE_CACHES.games))) {
    offlineInUse = false;
    return false;
  }
  const games = await caches.open(OFFLINE_CACHES.games);
  offlineInUse = (await games.keys()).length > 0;
  return offlineInUse;
}

/** Keeps every bundle this build lists, and drops ones an older build left. */
async function keepShell(): Promise<void> {
  const shell = await caches.open(OFFLINE_CACHES.shell);
  const wanted = new Set(manifestUrls());
  wanted.add(INDEX);
  const kept = await shell.keys();
  await Promise.all(
    kept
      .filter((request) => !wanted.has(new URL(request.url).pathname))
      .map((request) => shell.delete(request)),
  );
  const have = new Set(kept.map((request) => new URL(request.url).pathname));
  // The page is fetched every time: a kept one from an older build would point
  // at bundles just dropped above.
  have.delete(INDEX);
  const missing = [...wanted].filter((path) => !have.has(path));
  // A few at a time: a phone on a weak connection shouldn't open hundreds.
  for (let i = 0; i < missing.length; i += 8) {
    await Promise.all(
      missing.slice(i, i + 8).map(async (path) => {
        try {
          const response = await fetch(path, { cache: "reload" });
          if (response.ok) await shell.put(path, response);
        } catch {
          // Offline mid-way: the next activation or download finishes the job.
        }
      }),
    );
  }
}

// Known before the first request, so a device without downloads is never slowed.
void hasOfflineGames().catch(() => undefined);

worker.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const shell = await caches.open(OFFLINE_CACHES.shell);
        const response = await fetch(INDEX, { cache: "reload" });
        if (response.ok) await shell.put(INDEX, response);
      } catch {
        // No connection while installing: the page is kept on the next load.
      }
      await worker.skipWaiting();
    })(),
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const ours = new Set<string>(Object.values(OFFLINE_CACHES));
      for (const name of await caches.keys()) {
        if (name.startsWith("rk-") && !ours.has(name))
          await caches.delete(name);
      }
      // The workbox cache an earlier build's generated worker may have made.
      for (const name of await caches.keys()) {
        if (name.startsWith("workbox-precache")) await caches.delete(name);
      }
      await worker.clients.claim();
      if (await hasOfflineGames()) await keepShell();
    })(),
  );
});

worker.addEventListener("message", (event) => {
  const type = (event.data as { type?: string } | null)?.type;
  if (type === SW_MESSAGES.refresh) {
    offlineInUse = null;
    event.waitUntil(
      (async () => {
        try {
          if (await hasOfflineGames()) await keepShell();
          else await caches.delete(OFFLINE_CACHES.api);
        } finally {
          // The page may be waiting to call a download ready.
          event.ports[0]?.postMessage("done");
        }
      })(),
    );
  } else if (type === SW_MESSAGES.clearApi) {
    event.waitUntil(caches.delete(OFFLINE_CACHES.api));
  }
});

async function fromDownloads(request: Request): Promise<Response | undefined> {
  if (!(await caches.has(OFFLINE_CACHES.games))) return undefined;
  const games = await caches.open(OFFLINE_CACHES.games);
  return games.match(request.url);
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T | "timeout"> {
  return Promise.race([
    promise,
    new Promise<"timeout">((resolve) =>
      setTimeout(() => resolve("timeout"), ms),
    ),
  ]);
}

/** A kept response, marked so the app knows the server didn't answer. */
async function markedOffline(response: Response): Promise<Response> {
  const headers = new Headers(response.headers);
  headers.set(OFFLINE_HEADER, "1");
  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function keepApi(request: Request, response: Response): Promise<void> {
  const path = new URL(request.url).pathname;
  if (
    !isCacheableApiResponse(
      response.status,
      response.headers.get("content-type"),
      response.headers.get("content-length"),
      path,
    )
  ) {
    return;
  }
  const api = await caches.open(OFFLINE_CACHES.api);
  // Saves and states are kept without their per-device query.
  const key = /\/(saves|states)\/\d+\/content/.test(path)
    ? new URL(path, ORIGIN).href
    : request.url;
  await api.delete(key);
  await api.put(key, response);
  const keys = await api.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - API_CACHE_LIMIT))) {
    await api.delete(old);
  }
}

async function keptApi(request: Request): Promise<Response | undefined> {
  if (!(await caches.has(OFFLINE_CACHES.api))) return undefined;
  const api = await caches.open(OFFLINE_CACHES.api);
  const path = new URL(request.url).pathname;
  const hit =
    (await api.match(request.url)) ??
    (/\/(saves|states)\/\d+\/content/.test(path)
      ? await api.match(new URL(path, ORIGIN).href)
      : undefined);
  return hit ? markedOffline(hit) : undefined;
}

async function handleApi(event: FetchEventLike): Promise<Response> {
  const { request } = event;
  if (!(await hasOfflineGames())) return fetch(request);
  const network = fetch(request).then((response) => {
    event.waitUntil(keepApi(request, response.clone()).catch(() => undefined));
    return response;
  });
  // A failure after a kept answer was used must not surface as unhandled.
  network.catch(() => undefined);
  try {
    const first = await withTimeout(network, API_TIMEOUT_MS);
    if (first !== "timeout") return first;
    // Slow server: a kept answer now, or keep waiting when there is none.
    return (await keptApi(request)) ?? (await network);
  } catch (error) {
    const kept = await keptApi(request);
    if (kept) return kept;
    throw error;
  }
}

async function handleGameFile(request: Request): Promise<Response> {
  // A downloaded game plays from the device even with the server up: the
  // bytes are the same, and it saves the connection.
  return (await fromDownloads(request)) ?? fetch(request);
}

async function handleNavigate(event: FetchEventLike): Promise<Response> {
  const network = fetch(event.request).then((response) => {
    const type = response.headers.get("content-type") ?? "";
    if (response.ok && type.includes("text/html")) {
      const copy = response.clone();
      event.waitUntil(
        caches
          .open(OFFLINE_CACHES.shell)
          .then((shell) => shell.put(INDEX, copy))
          .catch(() => undefined),
      );
    }
    return response;
  });
  network.catch(() => undefined);
  const keptPage = async () =>
    (await caches.open(OFFLINE_CACHES.shell)).match(INDEX);
  try {
    const first = await withTimeout(network, NAVIGATE_TIMEOUT_MS);
    if (first !== "timeout") return first;
    return (await keptPage()) ?? (await network);
  } catch (error) {
    const kept = await keptPage();
    if (kept) return kept;
    throw error;
  }
}

async function handleHashedAsset(event: FetchEventLike): Promise<Response> {
  const shell = await caches.open(OFFLINE_CACHES.shell);
  const path = new URL(event.request.url).pathname;
  const kept = await shell.match(path);
  if (kept) return kept;
  const response = await fetch(event.request);
  if (response.ok && (await hasOfflineGames())) {
    const copy = response.clone();
    event.waitUntil(shell.put(path, copy).catch(() => undefined));
  }
  return response;
}

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  const route = routeFor(
    new URL(request.url),
    request.mode,
    request.method,
    ORIGIN,
  );
  // Nobody on this device downloaded a game: the worker touches nothing.
  if (route === null || offlineInUse === false) return;
  switch (route) {
    case "navigate":
      event.respondWith(handleNavigate(event));
      return;
    case "api":
      event.respondWith(handleApi(event));
      return;
    case "game-file":
      event.respondWith(handleGameFile(request));
      return;
    case "hashed-asset":
      event.respondWith(handleHashedAsset(event));
      return;
    case "downloaded-only":
      event.respondWith(
        fromDownloads(request).then((hit) => hit ?? fetch(request)),
      );
      return;
  }
});
