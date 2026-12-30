import type {
  CheatCatalogEntrySchema,
  CheatCatalogImportPayload,
  CheatCatalogImportResult,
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
  importBatch(romId: number, payload: CheatCatalogImportPayload) {
    return api.post<CheatCatalogImportResult>(
      `/roms/${romId}/cheat-catalog/import`,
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
