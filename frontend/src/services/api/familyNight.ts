import type { CustomLimitOffsetPage_SimpleRomSchema_ as GamePage } from "@/__generated__/models/CustomLimitOffsetPage_SimpleRomSchema_";
import api from "@/services/api";
import { buildGetRomsQuery } from "@/services/api/rom";

export const FAMILY_PAGE_SIZE = 8;
export type FamilyMode = "Split screen" | "Co-operative" | "Multiplayer";

export interface FamilyNightFilters {
  mode: FamilyMode;
  platformId: number | null;
  playerCount: string | null;
  ageRatings: string[];
}

export function familyNightQuery(
  filters: FamilyNightFilters,
  offset: number,
  limit = FAMILY_PAGE_SIZE,
) {
  return {
    ...buildGetRomsQuery({
      platformIds: filters.platformId ? [filters.platformId] : null,
      selectedGameModes: [filters.mode],
      gameModesLogic: "any",
      selectedPlayerCounts: filters.playerCount ? [filters.playerCount] : null,
      selectedAgeRatings: filters.ageRatings,
      filterMissing: false,
      filterPhysical: false,
      orderBy: "id",
      offset,
      limit,
      withTotal: true,
      withCharIndex: false,
      withRomIdIndex: false,
    }),
    metadata_only: false,
  };
}

export async function getFamilyNightGames(
  filters: FamilyNightFilters,
  offset: number,
  signal: AbortSignal,
  limit = FAMILY_PAGE_SIZE,
): Promise<GamePage> {
  const { data } = await api.get<GamePage>("/roms", {
    params: familyNightQuery(filters, offset, limit),
    signal,
  });
  return data;
}
