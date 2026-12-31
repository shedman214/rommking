// rommking: Library health — gaps in the library and one-tap fixes.
import api from "@/services/api";

export interface HealthRom {
  id: number;
  name: string;
  fs_name: string;
  platform: string;
  cover: string | null;
}
export interface HealthBucket {
  count: number;
  items: HealthRom[];
}
export interface BulkState {
  running: boolean;
  done: number;
  total: number;
  saved: number;
}
export interface LibraryHealth {
  total: number;
  unmatched: HealthBucket;
  no_cover: HealthBucket;
  no_summary: HealthBucket;
  no_genres: HealthBucket;
  no_age_ratings: HealthBucket;
  no_game_modes: HealthBucket;
  no_developers: HealthBucket;
  no_publishers: HealthBucket;
  no_franchises: HealthBucket;
  no_page_art: HealthBucket;
  ra_hash_unlinked: HealthBucket;
  ra_link_no_hash: HealthBucket;
  ra_hash_unconfirmed: HealthBucket;
  ra_hash_confirmed: number;
  missing_from_disk: number;
  bulk: BulkState;
}

async function get(): Promise<LibraryHealth> {
  return (await api.get<LibraryHealth>("/library-health")).data;
}
async function fetchArt(romId: number) {
  return (
    await api.post<{ logo: boolean; background: boolean; matched: boolean }>(
      `/roms/${romId}/fetch-page-art`,
    )
  ).data;
}
async function fetchAllArt(): Promise<BulkState> {
  return (await api.post<BulkState>("/library-health/fetch-page-art")).data;
}

export default { get, fetchArt, fetchAllArt };
