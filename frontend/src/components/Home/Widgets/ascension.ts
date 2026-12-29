import type { LeaderboardRow } from "./leaderboard";

export const XP_PER_ACHIEVEMENT = 10;
export const XP_PER_LEVEL = 100;
export const WEEKLY_GOAL = 5;

type ProgressSource = Pick<
  LeaderboardRow,
  "unlocks_total" | "unlocks_week" | "mastered"
>;

function count(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

export function ascensionProgress(row: ProgressSource) {
  const total = count(row.unlocks_total);
  const xp = total * XP_PER_ACHIEVEMENT;
  const level = 1 + Math.floor(xp / XP_PER_LEVEL);
  const levelXp = xp % XP_PER_LEVEL;
  const weekly =
    row.unlocks_week === undefined || !Number.isFinite(row.unlocks_week)
      ? null
      : count(row.unlocks_week);
  return {
    xp,
    level,
    levelPercent: (levelXp / XP_PER_LEVEL) * 100,
    remainingXp: XP_PER_LEVEL - levelXp,
    weekly,
    weeklyPercent:
      weekly === null ? 0 : Math.min(100, (weekly / WEEKLY_GOAL) * 100),
    weeklyComplete: weekly !== null && weekly >= WEEKLY_GOAL,
    firstAchievement: total > 0,
    firstMastery: count(row.mastered) > 0,
  };
}
