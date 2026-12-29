import {
  DEFAULT_MONTHLY_GOAL,
  DEFAULT_WEEKLY_GOAL,
  MONTHLY_GOALS,
  resolveAchievementGoal,
  WEEKLY_GOALS,
} from "@/utils/ascensionGoals";
import type { LeaderboardRow } from "./leaderboard";

export const XP_PER_ACHIEVEMENT = 10;
export const XP_PER_LEVEL = 100;

type ProgressSource = Pick<
  LeaderboardRow,
  "unlocks_total" | "unlocks_week" | "unlocks_month" | "mastered"
>;

function count(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function challenge(value: number | undefined, goal: number) {
  const earned =
    value === undefined || !Number.isFinite(value) ? null : count(value);
  return {
    earned,
    goal,
    percent: earned === null ? 0 : Math.min(100, (earned / goal) * 100),
    complete: earned !== null && earned >= goal,
  };
}

export function ascensionProgress(
  row: ProgressSource,
  weeklyTarget: unknown = DEFAULT_WEEKLY_GOAL,
  monthlyTarget: unknown = DEFAULT_MONTHLY_GOAL,
) {
  const total = count(row.unlocks_total);
  const xp = total * XP_PER_ACHIEVEMENT;
  const level = 1 + Math.floor(xp / XP_PER_LEVEL);
  const levelXp = xp % XP_PER_LEVEL;
  return {
    xp,
    level,
    levelPercent: (levelXp / XP_PER_LEVEL) * 100,
    remainingXp: XP_PER_LEVEL - levelXp,
    weekly: challenge(
      row.unlocks_week,
      resolveAchievementGoal(weeklyTarget, WEEKLY_GOALS, DEFAULT_WEEKLY_GOAL),
    ),
    monthly: challenge(
      row.unlocks_month,
      resolveAchievementGoal(
        monthlyTarget,
        MONTHLY_GOALS,
        DEFAULT_MONTHLY_GOAL,
      ),
    ),
    firstAchievement: total > 0,
    firstMastery: count(row.mastered) > 0,
  };
}
