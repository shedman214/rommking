import type { SimpleRom } from "@/stores/roms";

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

/** Export only the public player address and display metadata, never credentials. */
export function createSteamShortcutManifest(
  rom: SimpleRom,
  path: string,
  origin: string,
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
  return {
    version: 1,
    games: [
      {
        name:
          clean(rom.name || rom.fs_name_no_ext || rom.fs_name, 300) ||
          `Game ${rom.id}`,
        platform:
          clean(
            rom.platform_custom_name ||
              rom.platform_display_name ||
              rom.platform_slug,
            100,
          ) || "RomKing",
        url: url.href,
      },
    ],
  };
}
