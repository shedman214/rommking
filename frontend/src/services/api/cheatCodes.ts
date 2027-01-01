import type {
  CheatCodePayload,
  CheatCodeSchema,
  CheatSharingSchema,
  SharedCheatCodeSchema,
} from "@/__generated__";
import api from "@/services/api";

export default {
  list(romId: number) {
    return api.get<CheatCodeSchema[]>(`/roms/${romId}/cheat-codes`);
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
  /** Share or unshare every cheat the user owns, on every game. */
  setSharing(isPublic: boolean) {
    return api.put<CheatSharingSchema>("/roms/cheat-codes/sharing", {
      is_public: isPublic,
    });
  },
};
