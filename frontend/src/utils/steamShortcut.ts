import type { SimpleRom } from "@/stores/roms";
import { STEAM_AUTO_LAUNCH_QUERY } from "./playerPath";

function clean(value: string, limit: number): string {
  return [...value]
    .map((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127 ? " " : character;
    })
    .join("")
    .trim()
    .slice(0, limit);
}

const BROWSERS = {
  edge: {
    target: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    startIn: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application",
  },
  chrome: {
    target: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    startIn: "C:\\Program Files\\Google\\Chrome\\Application",
  },
  "chrome-flatpak": {
    target: "/usr/bin/flatpak",
    startIn: "/usr/bin",
  },
} as const;

type SteamBrowser = keyof typeof BROWSERS;

export function preferredSteamBrowser(userAgent: string): SteamBrowser {
  // Steam Deck Desktop Mode reports a Linux user agent, not a Deck model.
  if (/Linux|SteamOS/i.test(userAgent) && !/Android|Mobile/i.test(userAgent))
    return "chrome-flatpak";
  // Prefer the current Windows browser; Edge is the Windows fallback.
  return /Windows NT/.test(userAgent) &&
    /Chrome\//.test(userAgent) &&
    !/Edg\//.test(userAgent)
    ? "chrome"
    : "edge";
}

function createSteamShortcut(
  rom: SimpleRom,
  path: string,
  origin: string,
  browser: SteamBrowser,
) {
  const url = new URL(path, origin);
  if (
    url.origin !== origin ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^\/rom\/[1-9]\d*\/(ejs|jsdos|pico8|easyrpg|parchment|ruffle|stream)$/.test(
      url.pathname,
    )
  )
    throw new Error("Invalid RomKing player address");
  if (url.pathname.endsWith("/ejs")) {
    url.searchParams.set(STEAM_AUTO_LAUNCH_QUERY, "1");
  }
  const name =
    clean(rom.name || rom.fs_name_no_ext || rom.fs_name, 300) ||
    `Game ${rom.id}`;
  const platform =
    clean(
      rom.platform_custom_name ||
        rom.platform_display_name ||
        rom.platform_slug,
      100,
    ) || "RomKing";
  return {
    title: `${name} (${platform})`,
    ...BROWSERS[browser],
    launchOptions:
      (browser === "chrome-flatpak" ? "run com.google.Chrome " : "") +
      "--autoplay-policy=no-user-gesture-required --app=" +
      url.href,
    appendArgsToExecutable: false,
  };
}

export const STEAM_SHORTCUT_LIMIT = 10000;

/** Steam ROM Manager Manual parser uses an array, even for a single game. */
export function createBulkSteamShortcutManifest(
  entries: readonly { rom: SimpleRom; path: string }[],
  origin: string,
  browser: SteamBrowser = "edge",
) {
  if (!entries.length || entries.length > STEAM_SHORTCUT_LIMIT)
    throw new Error("Steam shortcut limit exceeded");
  const games = entries.map(({ rom, path }) =>
    createSteamShortcut(rom, path, origin, browser),
  );
  const counts = new Map<string, number>();
  for (const game of games)
    counts.set(game.title, (counts.get(game.title) ?? 0) + 1);
  return games.map((game, i) =>
    (counts.get(game.title) ?? 0) > 1
      ? { ...game, title: `${game.title} [${entries[i]!.rom.id}]` }
      : game,
  );
}

export function createSteamShortcutManifest(
  rom: SimpleRom,
  path: string,
  origin: string,
  browser: SteamBrowser = "edge",
) {
  return createBulkSteamShortcutManifest([{ rom, path }], origin, browser);
}

export function downloadSteamShortcutManifest(
  manifest: ReturnType<typeof createBulkSteamShortcutManifest>,
  filename: string,
) {
  const blob = new Blob([JSON.stringify(manifest, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
