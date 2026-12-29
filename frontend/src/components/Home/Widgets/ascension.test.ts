import { describe, expect, it } from "vitest";
import { ascensionProgress } from "./ascension";

const empty = {
  unlocks_total: 0,
  unlocks_week: 0,
  unlocks_month: 0,
  mastered: 0,
};

describe("ascensionProgress", () => {
  it("starts at level one with no XP or earned milestones", () => {
    expect(ascensionProgress(empty)).toEqual({
      xp: 0,
      level: 1,
      levelPercent: 0,
      remainingXp: 100,
      weekly: { earned: 0, goal: 5, percent: 0, complete: false },
      monthly: { earned: 0, goal: 25, percent: 0, complete: false },
      firstAchievement: false,
      firstMastery: false,
    });
  });

  it("derives levels and caps progress at the targets", () => {
    expect(
      ascensionProgress({
        unlocks_total: 27,
        unlocks_week: 8,
        unlocks_month: 27,
        mastered: 1,
      }),
    ).toEqual({
      xp: 270,
      level: 3,
      levelPercent: 70,
      remainingXp: 30,
      weekly: { earned: 8, goal: 5, percent: 100, complete: true },
      monthly: { earned: 27, goal: 25, percent: 100, complete: true },
      firstAchievement: true,
      firstMastery: true,
    });
  });

  it("advances exactly at the XP threshold", () => {
    const progress = ascensionProgress({
      ...empty,
      unlocks_total: 10,
      unlocks_week: 5,
    });
    expect(progress.level).toBe(2);
    expect(progress.levelPercent).toBe(0);
    expect(progress.remainingXp).toBe(100);
    expect(progress.weekly.complete).toBe(true);
  });

  it("does not invent weekly progress when an older server omits it", () => {
    const progress = ascensionProgress({
      unlocks_total: 42,
      unlocks_month: 0,
      mastered: 0,
    });
    expect(progress.weekly.earned).toBeNull();
    expect(progress.weekly.complete).toBe(false);
  });

  it("uses personal weekly and monthly targets", () => {
    const progress = ascensionProgress(
      { ...empty, unlocks_week: 5, unlocks_month: 25 },
      "10",
      "50",
    );
    expect(progress.weekly).toEqual({
      earned: 5,
      goal: 10,
      percent: 50,
      complete: false,
    });
    expect(progress.monthly).toEqual({
      earned: 25,
      goal: 50,
      percent: 50,
      complete: false,
    });
  });

  it("falls back to valid default targets for invalid preferences", () => {
    const progress = ascensionProgress(empty, "0", "invalid");
    expect(progress.weekly.goal).toBe(5);
    expect(progress.monthly.goal).toBe(25);
  });
});
