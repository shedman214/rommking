import { describe, expect, it } from "vitest";
import type { RAUserGameProgression } from "@/__generated__/models/RAUserGameProgression";
import { romFixture } from "@/utils/rom.fixtures";
import {
  huntCounts,
  rankedHuntIds,
  visibleHuntGames,
} from "./achievementHunt";

function progress(
  id: number,
  casual: number,
  hardcore: number,
  total = 10,
): RAUserGameProgression {
  return {
    rom_ra_id: id,
    max_possible: total,
    num_awarded: casual,
    num_awarded_hardcore: hardcore,
    earned_achievements: [],
  };
}

describe("Achievement Hunt Planner", () => {
  it("ranks unfinished sets by remaining achievements in the chosen mode", () => {
    const records = [
      progress(1, 10, 4),
      progress(2, 9, 8),
      progress(3, 10, 10),
      progress(4, 0, 0),
    ];
    expect(rankedHuntIds(records, "hardcore", "closest")).toEqual([2, 1]);
    expect(rankedHuntIds(records, "casual", "closest")).toEqual([2]);
    expect(rankedHuntIds(records, "casual", "complete")).toEqual([1, 3]);
    expect(rankedHuntIds(records, "hardcore", "complete")).toEqual([3]);
  });

  it("does not claim completion for missing counts or unknown set sizes", () => {
    expect(huntCounts(undefined, "hardcore")).toBeNull();
    expect(
      huntCounts(
        { ...progress(1, 10, 0), num_awarded_hardcore: null },
        "hardcore",
      ),
    ).toBeNull();
    expect(huntCounts(progress(1, 12, 11), "hardcore")).toEqual({
      earned: 10,
      total: 10,
    });
  });

  it("uses only returned hash-verified ROMs and deduplicates regional copies", () => {
    const records = new Map([
      [1, progress(1, 8, 7)],
      [2, progress(2, 8, 7)],
      [3, progress(3, 8, 7)],
    ]);
    const roms = [
      romFixture({
        id: 11,
        ra_id: 1,
        merged_ra_metadata: { hash_match: false },
      }),
      romFixture({
        id: 12,
        ra_id: 1,
        merged_ra_metadata: { hash_match: true },
      }),
      romFixture({
        id: 13,
        ra_id: 1,
        merged_ra_metadata: { hash_match: true },
      }),
      romFixture({
        id: 21,
        ra_id: 2,
        merged_ra_metadata: { hash_match: false },
      }),
    ];
    expect(
      visibleHuntGames(roms, records, "hardcore", "closest").map(
        (game) => game.rom.id,
      ),
    ).toEqual([12]);
  });

  it("does not show started games as fresh in the same mode", () => {
    const records = new Map([
      [1, progress(1, 5, 0)],
      [2, progress(2, 5, 1)],
    ]);
    const roms = [1, 2].map((id) =>
      romFixture({ id, ra_id: id, merged_ra_metadata: { hash_match: true } }),
    );
    expect(visibleHuntGames(roms, records, "casual", "fresh")).toEqual([]);
    expect(
      visibleHuntGames(roms, records, "hardcore", "fresh").map(
        (game) => game.id,
      ),
    ).toEqual([1]);
  });
});
