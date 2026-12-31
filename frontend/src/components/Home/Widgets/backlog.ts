import { isRomUserForAccount } from "@/composables/useWantToPlay";
import romApi, { hasVerifiedRetroAchievements } from "@/services/api/rom";
import type { SimpleRom } from "@/stores/roms";
import { toBrowserLocale } from "@/utils";
import { seriesFinished } from "@/utils/seriesTracker";

export const BACKLOG_LIMIT = 30;
export const BACKLOG_PAGE_SIZE = 12;

export interface BacklogEntry {
  id: number;
  week: string | null;
}

export function readBacklog(raw: unknown): BacklogEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: BacklogEntry[] = [];
  const seen = new Set<number>();
  for (const item of raw) {
    if (entries.length === BACKLOG_LIMIT) break;
    if (!item || typeof item !== "object") continue;
    const { id, week } = item as Partial<BacklogEntry>;
    if (
      typeof id !== "number" ||
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      seen.has(id)
    )
      continue;
    seen.add(id);
    entries.push({
      id,
      week:
        typeof week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(week)
          ? week
          : null,
    });
  }
  return entries;
}

/**
 * Hours with at most one decimal, in the user's language. RomKing's locale ids
 * use an underscore (en_US), which `Intl` and vue-i18n's `n()` reject.
 */
export function formatHours(hours: number, locale: string): string {
  return new Intl.NumberFormat(toBrowserLocale(locale), {
    maximumFractionDigits: 1,
  }).format(hours);
}

export function backlogWeek(now = new Date()): string {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export function moveBacklog(
  entries: BacklogEntry[],
  id: number,
  direction: -1 | 1,
  visibleIds: number[],
): BacklogEntry[] {
  const visible = visibleIds.indexOf(id);
  const other = visibleIds[visible + direction];
  if (visible < 0 || other === undefined) return entries;
  const index = entries.findIndex((entry) => entry.id === id);
  const target = entries.findIndex((entry) => entry.id === other);
  if (index < 0 || target < 0) return entries;
  const result = [...entries];
  [result[index], result[target]] = [result[target]!, result[index]!];
  return result;
}

function available(rom: SimpleRom, account: number): boolean {
  return (
    isRomUserForAccount(rom.rom_user, account) &&
    !rom.rom_user.hidden &&
    rom.has_file_on_disk &&
    !rom.missing_from_fs &&
    !rom.is_metadata_only
  );
}

export async function loadBacklog(
  entries: BacklogEntry[],
  account: number,
  signal: AbortSignal,
): Promise<SimpleRom[]> {
  if (!entries.length) return [];
  const { data } = await romApi.getRoms({
    romIds: entries.map((entry) => entry.id),
    withTotal: false,
    withCharIndex: false,
    withRomIdIndex: false,
    signal,
  });
  signal.throwIfAborted();
  const byId = new Map(
    data.items
      .filter((rom) => available(rom, account))
      .map((rom) => [rom.id, rom]),
  );
  return entries.flatMap(({ id }) => {
    const rom = byId.get(id);
    return rom ? [rom] : [];
  });
}

export async function loadWishlist(
  account: number,
  query: string,
  achievements: boolean,
  offset: number,
  signal: AbortSignal,
) {
  const { data } = await romApi.getRoms({
    selectedStatuses: ["wishlist"],
    searchTerm: query || null,
    filterPlayables: true,
    filterMissing: false,
    ...(achievements ? { filterRA: true, filterVerified: true } : {}),
    orderBy: "name",
    orderDir: "asc",
    limit: BACKLOG_PAGE_SIZE,
    offset,
    withTotal: true,
    withCharIndex: false,
    withRomIdIndex: false,
    signal,
  });
  signal.throwIfAborted();
  return {
    items: data.items.filter(
      (rom) =>
        available(rom, account) &&
        rom.rom_user.wishlist === true &&
        (!achievements || hasVerifiedRetroAchievements(rom)),
    ),
    total: data.total ?? 0,
  };
}

export function backlogStatus(rom: SimpleRom): string {
  if (seriesFinished(rom)) return "rom.status-finished";
  if (rom.rom_user.status === "retired") return "rom.status-retired";
  if (rom.rom_user.status === "never_playing")
    return "rom.status-never-playing";
  if (
    rom.rom_user.now_playing ||
    rom.rom_user.last_played ||
    rom.rom_user.completion > 0 ||
    rom.rom_user.status === "incomplete"
  )
    return "home.backlog-in-progress";
  return "home.backlog-planned";
}

export function nextBacklogGame(roms: SimpleRom[]): SimpleRom | null {
  return (
    roms.find(
      (rom) =>
        !seriesFinished(rom) &&
        rom.rom_user.status !== "retired" &&
        rom.rom_user.status !== "never_playing",
    ) ?? null
  );
}

export function storyHours(rom: SimpleRom): number | null {
  const seconds = rom.hltb_metadata?.main_story;
  return typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
    ? seconds / 3600
    : null;
}
