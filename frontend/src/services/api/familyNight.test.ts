import { describe, expect, it, vi } from "vitest";
import {
  FAMILY_PAGE_SIZE,
  familyNightQuery,
  type FamilyNightFilters,
} from "./familyNight";

vi.mock("@/services/api", () => ({ default: { get: vi.fn() } }));
vi.mock("@/services/socket", () => ({ default: { emit: vi.fn() } }));

const filters: FamilyNightFilters = {
  mode: "Split screen",
  platformId: null,
  playerCount: null,
  ageRatings: [],
};

describe("familyNightQuery", () => {
  it("defaults to a bounded split-screen page of games with files", () => {
    expect(familyNightQuery(filters, 0)).toMatchObject({
      game_modes: ["Split screen"],
      game_modes_logic: "any",
      missing: false,
      physical: false,
      metadata_only: false,
      limit: FAMILY_PAGE_SIZE,
      offset: 0,
      with_total: true,
      with_char_index: false,
      with_rom_id_index: false,
    });
  });

  it("combines platform, player count, mode and age rating filters", () => {
    expect(
      familyNightQuery(
        {
          mode: "Co-operative",
          platformId: 3,
          playerCount: "1-4",
          ageRatings: ["E", "E10+"],
        },
        8,
      ),
    ).toMatchObject({
      game_modes: ["Co-operative"],
      platform_ids: [3],
      player_counts: ["1-4"],
      age_ratings: ["E", "E10+"],
      age_ratings_logic: "any",
      offset: 8,
    });
  });

  it("keeps identical constraints for a random single-game request", () => {
    expect(familyNightQuery(filters, 14, 1)).toEqual({
      ...familyNightQuery(filters, 0),
      offset: 14,
      limit: 1,
    });
  });
});
