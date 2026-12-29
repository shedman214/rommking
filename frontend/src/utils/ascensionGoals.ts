export const WEEKLY_GOALS = [5, 10, 20, 30, 50] as const;
export const MONTHLY_GOALS = [10, 25, 50, 100, 200] as const;

export const DEFAULT_WEEKLY_GOAL = 5;
export const DEFAULT_MONTHLY_GOAL = 25;

export function resolveAchievementGoal(
  value: unknown,
  options: readonly number[],
  fallback: number,
): number {
  if (typeof value !== "string" && typeof value !== "number") return fallback;
  const goal = Number(value);
  return options.includes(goal) ? goal : fallback;
}
