import type { RAUserGameProgression } from "@/__generated__/models/RAUserGameProgression";
import type { SimpleRom } from "@/stores/roms";

export function seriesFinished(rom: SimpleRom): boolean {
  const { status, completion } = rom.rom_user;
  return (
    status === "finished" || status === "completed_100" || completion >= 100
  );
}

export function nextSeriesGame(roms: readonly SimpleRom[]): SimpleRom | null {
  return (
    roms.find(
      (rom) =>
        !seriesFinished(rom) &&
        !rom.missing_from_fs &&
        !rom.is_metadata_only &&
        rom.rom_user.status !== "retired" &&
        rom.rom_user.status !== "never_playing",
    ) ?? null
  );
}

export function seriesAchievementProgress(
  rom: SimpleRom,
  progress: ReadonlyMap<number, RAUserGameProgression>,
) {
  if (!rom.ra_id || !rom.merged_ra_metadata?.hash_match) return null;
  const game = progress.get(rom.ra_id);
  if (
    !game?.max_possible ||
    (game.num_awarded === null && game.num_awarded_hardcore === null)
  )
    return null;
  return {
    got: Math.min(
      game.max_possible,
      Math.max(game.num_awarded ?? 0, game.num_awarded_hardcore ?? 0),
    ),
    max: game.max_possible,
  };
}
