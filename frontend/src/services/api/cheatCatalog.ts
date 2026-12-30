import type {
  CheatCatalogEntrySchema,
  CheatCatalogPayload,
  CheatCatalogReview,
  CheatCatalogSchema,
} from "@/__generated__";
import api from "@/services/api";

export default {
  list(romId: number) {
    return api.get<CheatCatalogSchema>(`/roms/${romId}/cheat-catalog`);
  },
  submit(romId: number, payload: CheatCatalogPayload) {
    return api.post<CheatCatalogEntrySchema>(
      `/roms/${romId}/cheat-catalog`,
      payload,
    );
  },
  review(romId: number, id: number, payload: CheatCatalogReview) {
    return api.put<CheatCatalogEntrySchema>(
      `/roms/${romId}/cheat-catalog/${id}/review`,
      payload,
    );
  },
};
