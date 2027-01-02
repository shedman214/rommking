import type { SimpleRom } from "@/stores/roms";

export const HOME_LAYOUTS = [
  "classic",
  "cinema",
  "cover-flow",
  "handheld",
  "tv",
] as const;

export type HomeLayout = (typeof HOME_LAYOUTS)[number];

export function resolveHomeLayout(
  value: string,
  legacyCinema: boolean,
): HomeLayout {
  return (
    HOME_LAYOUTS.find((layout) => layout === value) ??
    (legacyCinema ? "cinema" : "classic")
  );
}

export const HOME_LAYOUT_OPTIONS = [
  {
    id: "classic",
    icon: "mdi-view-dashboard-outline",
    label: "home.layout-classic",
  },
  {
    id: "cinema",
    icon: "mdi-movie-open-outline",
    label: "home.layout-cinema",
  },
  {
    id: "cover-flow",
    icon: "mdi-view-carousel-outline",
    label: "home.layout-cover-flow",
  },
  {
    id: "handheld",
    icon: "mdi-gamepad-variant-outline",
    label: "home.layout-handheld",
  },
  {
    id: "tv",
    icon: "mdi-television",
    label: "home.layout-tv",
  },
] as const;

/** TV layout prioritizes games without replacing the saved dashboard order. */
export const TV_ROW_ORDER = [
  "continue",
  "recent",
  "recommended",
  "save-point",
  "platforms",
  "collections",
  "smart-collections",
  "virtual-collections",
] as const;

/** Pick the latest played visible game, even if favorites lead its shelf. */
export function pickTvSpotlight(
  recent: readonly SimpleRom[],
  candidates: readonly SimpleRom[],
): SimpleRom | null {
  let latest: SimpleRom | null = null;
  let latestTime = Number.NEGATIVE_INFINITY;
  for (const rom of recent) {
    const played = Date.parse(rom.rom_user?.last_played ?? "");
    if (Number.isFinite(played) && played > latestTime) {
      latest = rom;
      latestTime = played;
    }
  }
  return latest ?? candidates[0] ?? null;
}
