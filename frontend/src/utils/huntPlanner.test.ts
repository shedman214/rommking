import { describe, expect, it } from "vitest";
import type { HuntGame } from "@/__generated__";
import {
  almostThere,
  awardCounts,
  beatenNotMastered,
  forMode,
  goalReached,
  goneCold,
  GOALS_MAX,
  isMastered,
  parseGoals,
  percent,
  pickNext,
  pointsLeft,
  serializeGoals,
} from "@/utils/huntPlanner";

function game(over: Partial<HuntGame> = {}): HuntGame {
  return {
    rom_id: 1,
    name: "Game",
    platform: "NES",
    platform_slug: "nes",
    cover: null,
    ra_id: 1,
    achievements: 10,
    earned: 0,
    earned_hardcore: 0,
    points_total: null,
    points_earned: null,
    points_earned_hardcore: null,
    award: null,
    last_unlock: null,
    want_to_play: false,
    ...over,
  };
}

describe("huntPlanner", () => {
  it("works out percent, mastery and points left", () => {
    expect(percent(game({ earned: 3 }))).toBe(30);
    expect(percent(game({ achievements: 0 }))).toBe(0);
    expect(isMastered(game({ earned: 10 }))).toBe(true);
    expect(isMastered(game({ award: "completed", earned: 2 }))).toBe(true);
    expect(pointsLeft(game({ points_total: 50, points_earned: 20 }))).toBe(30);
    expect(pointsLeft(game())).toBeNull();
  });

  it("sorts almost there by percent and drops mastered sets", () => {
    const a = game({ rom_id: 1, earned: 9 });
    const b = game({ rom_id: 2, earned: 4 });
    const done = game({ rom_id: 3, earned: 10 });
    expect(almostThere([b, done, a]).map((g) => g.rom_id)).toEqual([1, 2]);
  });

  it("lists beaten sets with the fewest left first", () => {
    const far = game({ rom_id: 1, earned: 2, award: "beaten-softcore" });
    const near = game({ rom_id: 2, earned: 8, award: "beaten-hardcore" });
    const plain = game({ rom_id: 3, earned: 9 });
    expect(beatenNotMastered([far, plain, near]).map((g) => g.rom_id)).toEqual([
      2, 1,
    ]);
  });

  it("lists the oldest last unlock first as gone cold", () => {
    const recent = game({ rom_id: 1, earned: 1, last_unlock: "2026-12-01" });
    const old = game({ rom_id: 2, earned: 1, last_unlock: "2024-03-01" });
    expect(goneCold([recent, old]).map((g) => g.rom_id)).toEqual([2, 1]);
  });

  it("parses goals defensively and round-trips them", () => {
    expect(parseGoals("")).toEqual([]);
    expect(parseGoals("not json")).toEqual([]);
    expect(parseGoals('{"rom_id":1}')).toEqual([]);
    const goals = parseGoals(
      '[{"rom_id":1,"target":"beat"},{"rom_id":1},{"rom_id":"x"},{"rom_id":2,"target":"odd"}]',
    );
    expect(goals).toEqual([
      { rom_id: 1, target: "beat" },
      { rom_id: 2, target: "master" },
    ]);
    expect(parseGoals(serializeGoals(goals))).toEqual(goals);
    expect(serializeGoals([])).toBe("");
    const many = Array.from({ length: 9 }, (_, i) => ({ rom_id: i }));
    expect(parseGoals(JSON.stringify(many))).toHaveLength(GOALS_MAX);
  });

  it("checks a goal against its target", () => {
    const beaten = game({ earned: 5, award: "beaten-softcore" });
    expect(goalReached({ rom_id: 1, target: "beat" }, beaten)).toBe(true);
    expect(goalReached({ rom_id: 1, target: "master" }, beaten)).toBe(false);
  });

  it("picks a half-done set first, then Want to play, skipping goals", () => {
    const half = game({ rom_id: 1, earned: 6 });
    const low = game({ rom_id: 2, earned: 1 });
    const wanted = game({ rom_id: 3, want_to_play: true });
    const fresh = game({ rom_id: 4 });
    const first = () => 0;
    expect(pickNext([half, low], [wanted, fresh], [], first)?.rom_id).toBe(1);
    const pinned = [{ rom_id: 1, target: "master" as const }];
    expect(pickNext([half, low], [wanted, fresh], pinned, first)?.rom_id).toBe(
      3,
    );
    expect(pickNext([low], [fresh], [], first)?.rom_id).toBe(2);
    expect(pickNext([], [], [], first)).toBeNull();
  });

  it("avoids the game on screen unless it is the only one", () => {
    const a = game({ rom_id: 1, earned: 6 });
    const b = game({ rom_id: 2, earned: 7 });
    expect(pickNext([a, b], [], [], () => 0, 2)?.rom_id).toBe(1);
    expect(pickNext([a], [], [], () => 0, 1)?.rom_id).toBe(1);
  });
});

describe("forMode", () => {
  const softBeaten = game({
    rom_id: 1,
    earned: 8,
    earned_hardcore: 3,
    points_earned: 40,
    points_earned_hardcore: 15,
    award: "beaten-softcore",
  });
  const hardMastered = game({
    rom_id: 2,
    earned: 10,
    earned_hardcore: 10,
    award: "mastered",
  });

  it("leaves casual progress alone", () => {
    expect(forMode([softBeaten], "casual")[0]).toBe(softBeaten);
  });

  it("uses hardcore unlocks and drops softcore awards", () => {
    const [soft, hard] = forMode([softBeaten, hardMastered], "hardcore");
    expect(soft).toMatchObject({ earned: 3, points_earned: 15, award: null });
    expect(hard).toMatchObject({ earned: 10, award: "mastered" });
    expect(isMastered(hard!)).toBe(true);
  });

  it("counts awards like the server", () => {
    expect(awardCounts([softBeaten, hardMastered])).toEqual({
      beaten: 1,
      mastered: 1,
    });
    expect(awardCounts(forMode([softBeaten, hardMastered], "hardcore"))).toEqual(
      { beaten: 0, mastered: 1 },
    );
  });
});
