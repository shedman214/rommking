import romApi, {
  hasVerifiedRetroAchievements,
  type GetRomsParams,
} from "@/services/api/rom";
import type { SimpleRom } from "@/stores/roms";

export const DISCOVERY_ROWS = [
  {
    id: "hidden-gems",
    label: "home.discovery-hidden-gems",
    icon: "mdi-diamond-stone",
  },
  {
    id: "forgotten-favorites",
    label: "home.discovery-forgotten-favorites",
    icon: "mdi-heart-outline",
  },
  {
    id: "ra-discovery",
    label: "home.discovery-retroachievements",
    icon: "mdi-trophy-outline",
  },
  {
    id: "random-hacks",
    label: "home.discovery-random-hacks",
    icon: "mdi-wrench-outline",
  },
] as const;

export type DiscoveryKind = (typeof DISCOVERY_ROWS)[number]["id"];
export const DISCOVERY_LIMIT = 8;
const SAMPLE_SIZE = DISCOVERY_LIMIT * 3;
const MAX_SAMPLE_PAGES = 4;
const DAY_MS = 86_400_000;
const FAVORITES_INACTIVE_DAYS = 30;

function available(rom: SimpleRom): boolean {
  return rom.has_file_on_disk && !rom.missing_from_fs;
}

const baseParams = {
  filterPlayables: true,
  filterMissing: false,
  groupByMetaId: true,
  withCharIndex: false,
  withRomIdIndex: false,
} satisfies GetRomsParams;

async function sample(
  filters: GetRomsParams,
  matches: (rom: SimpleRom) => boolean,
  signal: AbortSignal,
): Promise<SimpleRom[]> {
  const { data: count } = await romApi.getRoms({
    ...baseParams,
    ...filters,
    limit: 1,
    withTotal: true,
    signal,
  });
  signal.throwIfAborted();
  const pages = Math.ceil((count.total ?? 0) / SAMPLE_SIZE);
  if (!pages) return [];

  const start = Math.floor(Math.random() * pages);
  const found = new Map<number, SimpleRom>();
  for (let i = 0; i < Math.min(pages, MAX_SAMPLE_PAGES); i += 1) {
    const { data } = await romApi.getRoms({
      ...baseParams,
      ...filters,
      limit: SAMPLE_SIZE,
      offset: ((start + i) % pages) * SAMPLE_SIZE,
      orderBy: "id",
      orderDir: "asc",
      withTotal: false,
      signal,
    });
    signal.throwIfAborted();
    for (const rom of data.items) {
      if (available(rom) && matches(rom)) found.set(rom.id, rom);
    }
    if (found.size >= DISCOVERY_LIMIT) break;
  }

  const roms = [...found.values()];
  for (let i = roms.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [roms[i], roms[j]] = [roms[j]!, roms[i]!];
  }
  return roms.slice(0, DISCOVERY_LIMIT);
}

export async function loadDiscoveryRoms(
  kind: DiscoveryKind,
  signal: AbortSignal,
  now = Date.now(),
): Promise<SimpleRom[]> {
  if (kind === "ra-discovery") {
    return sample(
      { filterRA: true, filterVerified: true },
      hasVerifiedRetroAchievements,
      signal,
    );
  }
  if (kind === "random-hacks") {
    return sample(
      { selectedReleaseTypes: ["hack"] },
      (rom) => rom.release_types.includes("hack"),
      signal,
    );
  }

  const hiddenGems = kind === "hidden-gems";
  const { data } = await romApi.getRoms({
    ...baseParams,
    ...(hiddenGems
      ? { filterLastPlayed: false, averageRatingMin: 80 }
      : { filterFavorites: true, filterLastPlayed: true }),
    orderBy: hiddenGems ? "average_rating" : "last_played",
    orderDir: hiddenGems ? "desc" : "asc",
    limit: SAMPLE_SIZE,
    withTotal: false,
    signal,
  });
  signal.throwIfAborted();

  const cutoff = now - FAVORITES_INACTIVE_DAYS * DAY_MS;
  return data.items
    .filter((rom) => {
      if (!available(rom)) return false;
      const lastPlayed = rom.rom_user?.last_played;
      return hiddenGems
        ? !lastPlayed
        : !!lastPlayed && new Date(lastPlayed).getTime() <= cutoff;
    })
    .slice(0, DISCOVERY_LIMIT);
}
