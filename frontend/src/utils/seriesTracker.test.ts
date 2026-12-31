import { describe, expect, it } from "vitest";
import type { RAUserGameProgression } from "@/__generated__/models/RAUserGameProgression";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import {
  nextSeriesGame,
  seriesAchievementProgress,
  seriesFinished,
} from "./seriesTracker";

describe("Game series tracker", () => {
  it("counts both finished and fully completed games", () => {
    for (const status of ["finished", "completed_100"] as const) {
      expect(
        seriesFinished(romFixture({ rom_user: romUserFixture({ status }) })),
      ).toBe(true);
    }
    expect(
      seriesFinished(
        romFixture({ rom_user: romUserFixture({ completion: 100 }) }),
      ),
    ).toBe(true);
    expect(seriesFinished(romFixture())).toBe(false);
  });

  it("picks the first unfinished available game in the supplied release order", () => {
    const games = [
      romFixture({ id: 1, rom_user: romUserFixture({ status: "finished" }) }),
      romFixture({ id: 2, missing_from_fs: true }),
      romFixture({ id: 3, is_metadata_only: true }),
      romFixture({ id: 4, rom_user: romUserFixture({ status: "retired" }) }),
      romFixture({
        id: 5,
        rom_user: romUserFixture({ status: "never_playing" }),
      }),
      romFixture({ id: 6 }),
      romFixture({ id: 7 }),
    ];
    expect(nextSeriesGame(games)?.id).toBe(6);
    expect(nextSeriesGame(games.slice(0, 5))).toBeNull();
  });

  it("only shows synced achievement counts for verified matches", () => {
    const results = new Map<number, RAUserGameProgression>([
      [
        7,
        {
          rom_ra_id: 7,
          max_possible: 10,
          num_awarded: 8,
          num_awarded_hardcore: 6,
          earned_achievements: [],
        },
      ],
    ]);
    const rom = romFixture({
      ra_id: 7,
      merged_ra_metadata: { hash_match: true },
    });
    expect(seriesAchievementProgress(rom, results)).toEqual({
      got: 8,
      max: 10,
    });
    expect(
      seriesAchievementProgress(
        { ...rom, merged_ra_metadata: { hash_match: false } },
        results,
      ),
    ).toBeNull();
    expect(seriesAchievementProgress(rom, new Map())).toBeNull();
  });
});
