import type { RAUserGameProgression } from "@/__generated__/models/RAUserGameProgression";
import type { SimpleRom } from "@/stores/roms";

export type HuntMode = "hardcore" | "casual";
export type HuntCategory = "closest" | "fresh" | "complete";

export function huntCounts(
  progress: RAUserGameProgression | undefined,
  mode: HuntMode,
  fallbackTotal = 0,
) {
  const total = progress?.max_possible ?? fallbackTotal;
  const earned = progress
    ? mode === "hardcore"
      ? progress.num_awarded_hardcore
      : progress.num_awarded === null
        ? null
        : Math.max(progress.num_awarded, progress.num_awarded_hardcore ?? 0)
    : 0;
  if (!total || earned === null || earned < 0) return null;
  return { total, earned: Math.min(earned, total) };
}

export function rankedHuntIds(
  progress: RAUserGameProgression[],
  mode: HuntMode,
  category: Exclude<HuntCategory, "fresh">,
): number[] {
  const ranked = progress
    .flatMap((game) => {
      const counts = huntCounts(game, mode);
      if (!game.rom_ra_id || !counts || !counts.earned) return [];
      const remaining = counts.total - counts.earned;
      if (category === "complete" ? remaining !== 0 : remaining === 0)
        return [];
      return [{ id: game.rom_ra_id, remaining }];
    })
    .sort((a, b) => a.remaining - b.remaining || a.id - b.id)
    .map((game) => game.id);
  return [...new Set(ranked)];
}

export function visibleHuntGames(
  roms: SimpleRom[],
  progress: Map<number, RAUserGameProgression>,
  mode: HuntMode,
  category: HuntCategory,
) {
  const seen = new Set<number>();
  return roms.flatMap((rom) => {
    const id = rom.ra_id;
    if (!id || seen.has(id) || !rom.merged_ra_metadata?.hash_match) return [];
    const counts = huntCounts(
      progress.get(id),
      mode,
      rom.merged_ra_metadata.achievements?.length,
    );
    if (!counts) return [];
    const remaining = counts.total - counts.earned;
    if (
      (category === "fresh" && counts.earned !== 0) ||
      (category === "closest" && (!counts.earned || !remaining)) ||
      (category === "complete" && remaining !== 0)
    )
      return [];
    seen.add(id);
    return [{ rom, id, ...counts, remaining }];
  });
}
