export type PlayerSlug =
  "stream" | "jsdos" | "ejs" | "pico8" | "easyrpg" | "parchment" | "ruffle";

export const STEAM_AUTO_LAUNCH_QUERY = "steam";

/** The route of a ROM's player. */
export function playerPath(romId: number, slug: PlayerSlug): string {
  return `/rom/${romId}/${slug}`;
}

export type PlayTarget = "auto" | "local" | "stream";

export type PlayerAvailability = Record<
  PlayerSlug,
  { readonly value: boolean }
>;

export function selectPlayerSlug(
  available: PlayerAvailability,
  target: PlayTarget,
  connected: boolean,
): PlayerSlug | null {
  if (target === "stream") return available.stream.value ? "stream" : null;
  if (target === "auto" && connected && available.stream.value) return "stream";
  for (const slug of [
    "jsdos",
    "ejs",
    "pico8",
    "easyrpg",
    "parchment",
    "ruffle",
  ] as const) {
    if (available[slug].value) return slug;
  }
  return null;
}
