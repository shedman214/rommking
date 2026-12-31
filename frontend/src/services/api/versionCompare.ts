// rommking: Game Version Comparison, every copy of one game side by side.
import api from "@/services/api";

export type VersionRelation = "this" | "version" | "platform";
export type VersionPlayMode = "browser" | "stream";
export type VersionReason =
  | "playable"
  | "verified"
  | "ra_hash"
  | "ra_set"
  | "english"
  | "newest_revision"
  | "rating"
  | "main";

export type GameVersion = {
  rom_id: number;
  name: string;
  file_name: string;
  relation: VersionRelation;
  platform_id: number;
  platform_name: string;
  platform_slug: string;
  regions: string[];
  languages: string[];
  revision: string | null;
  version: string | null;
  size_bytes: number;
  rating: number | null;
  ra_id: number | null;
  ra_achievements: number | null;
  ra_hash_match: boolean;
  verified: boolean;
  play: VersionPlayMode | null;
  is_main: boolean;
  last_played: string | null;
};

export type VersionComparison = {
  rom_id: number;
  versions: GameVersion[];
  suggested_id: number | null;
  reasons: VersionReason[];
};

export async function getVersions(romId: number): Promise<VersionComparison> {
  const { data } = await api.get<VersionComparison>(`/roms/${romId}/versions`);
  return data;
}
