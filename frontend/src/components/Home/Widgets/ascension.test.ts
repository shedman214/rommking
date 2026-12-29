import { describe, expect, it } from "vitest";
import { ascensionProgress } from "./ascension";

describe("ascensionProgress", () => {
  it("starts at level one with no XP or earned milestones", () => {
    expect(
      ascensionProgress({
        unlocks_total: 0,
        unlocks_week: 0,
        mastered: 0,
      }),
    ).toEqual({
      xp: 0,
      level: 1,
      levelPercent: 0,
      remainingXp: 100,
      weekly: 0,
      weeklyPercent: 0,
      weeklyComplete: false,
      firstAchievement: false,
      firstMastery: false,
    });
  });

  it("derives levels and caps weekly progress at the target", () => {
    expect(
      ascensionProgress({
        unlocks_total: 27,
        unlocks_week: 8,
        mastered: 1,
      }),
    ).toEqual({
      xp: 270,
      level: 3,
      levelPercent: 70,
      remainingXp: 30,
      weekly: 8,
      weeklyPercent: 100,
      weeklyComplete: true,
      firstAchievement: true,
      firstMastery: true,
    });
  });

  it("advances exactly at the XP threshold", () => {
    const progress = ascensionProgress({
      unlocks_total: 10,
      unlocks_week: 5,
      mastered: 0,
    });
    expect(progress.level).toBe(2);
    expect(progress.levelPercent).toBe(0);
    expect(progress.remainingXp).toBe(100);
    expect(progress.weeklyComplete).toBe(true);
  });

  it("does not invent weekly progress when an older server omits it", () => {
    const progress = ascensionProgress({
      unlocks_total: 42,
      mastered: 0,
    });
    expect(progress.weekly).toBeNull();
    expect(progress.weeklyComplete).toBe(false);
  });
});
