// rommking: the same game in the library on other platforms.
import api from "@/services/api";

export type AlsoOn = {
  rom_id: number;
  name: string;
  platform_id: number;
  platform_slug: string;
  platform_fs_slug: string;
  platform_name: string;
};

async function getAlsoOn(romId: number): Promise<AlsoOn[]> {
  const { data } = await api.get<AlsoOn[]>(`/roms/${romId}/also-on`);
  return data;
}

export default { getAlsoOn };

// rommking: the other games of this game's series ("Level Select").
export type LevelSelectGame = {
  rom_id: number;
  name: string;
  platform_name: string;
  release_year: number | null;
};

export async function getLevelSelect(
  romId: number,
): Promise<LevelSelectGame[]> {
  const { data } = await api.get<LevelSelectGame[]>(
    `/roms/${romId}/level-select`,
  );
  return data;
}
