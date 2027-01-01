import type {
  CheatCodePayload,
  CheatPageSchema,
  CheatCodeSchema,
  CheatSharingSchema,
  LibretroCheatsSchema,
  SharedCheatCodeSchema,
} from "@/__generated__";
import api from "@/services/api";

export default {
  list(romId: number, signal?: AbortSignal) {
    return api.get<CheatCodeSchema[]>(
      `/roms/${romId}/cheat-codes`,
      signal ? { signal } : undefined,
    );
  },
  /** Cheats other users chose to share for this game. */
  shared(romId: number) {
    return api.get<SharedCheatCodeSchema[]>(
      `/roms/${romId}/cheat-codes/shared`,
    );
  },
  create(romId: number, payload: CheatCodePayload) {
    return api.post<CheatCodeSchema>(`/roms/${romId}/cheat-codes`, payload);
  },
  update(romId: number, id: number, payload: CheatCodePayload) {
    return api.put<CheatCodeSchema>(
      `/roms/${romId}/cheat-codes/${id}`,
      payload,
    );
  },
  remove(romId: number, id: number) {
    return api.delete(`/roms/${romId}/cheat-codes/${id}`);
  },
  /** libretro's cheat files for this game's version; `name` picks another. */
  libretro(romId: number, name?: string) {
    return api.get<LibretroCheatsSchema>(
      `/roms/${romId}/cheat-codes/libretro`,
      {
        params: name ? { name } : {},
      },
    );
  },
  /** One page of a supported cheat site, read by the server. */
  page(url: string) {
    return api.post<CheatPageSchema>("/roms/cheat-codes/page", { url });
  },
  /** Share or unshare every cheat the user owns, on every game. */
  setSharing(isPublic: boolean) {
    return api.put<CheatSharingSchema>("/roms/cheat-codes/sharing", {
      is_public: isPublic,
    });
  },
};
