import type { CheatCodePayload, CheatCodeSchema } from "@/__generated__";
import api from "@/services/api";

export default {
  list(romId: number) {
    return api.get<CheatCodeSchema[]>(`/roms/${romId}/cheat-codes`);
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
};
