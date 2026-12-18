// Checklists: curated game lists compared against the library.
import api from "@/services/api";

export interface Checklist {
  id: number;
  name: string;
  description: string;
  item_count: number;
  /** One game per line: `Title | Platform | IGDB id`. */
  text: string;
}

export interface ChecklistInput {
  name: string;
  description?: string;
  text?: string;
  default_platform?: string;
}

export interface OwnedRom {
  id: number;
  name: string;
  platform_id: number;
  platform_name: string;
}

export type ChecklistStatus = "owned" | "other_platform" | "missing";

export interface ChecklistItemResult {
  id: number;
  title: string;
  platform: string;
  platform_id: number | null;
  platform_name: string | null;
  igdb_id: number | null;
  status: ChecklistStatus;
  matched_by: "igdb" | "title" | null;
  owned: OwnedRom[];
  elsewhere: OwnedRom[];
}

export interface ChecklistComparison {
  checklist: Checklist;
  summary: Record<ChecklistStatus | "total", number>;
  items: ChecklistItemResult[];
}

const list = () => api.get<Checklist[]>("/checklists");
const create = (data: ChecklistInput) => api.post<Checklist>("/checklists", data);
const update = (id: number, data: ChecklistInput) =>
  api.put<Checklist>(`/checklists/${id}`, data);
const remove = (id: number) => api.delete(`/checklists/${id}`);
const compare = (id: number) =>
  api.get<ChecklistComparison>(`/checklists/${id}/compare`);

// rommking: ready-made "Top N <platform>" lists from IGDB ratings.
export interface CatalogueEntry {
  platform_id: number;
  platform: string;
  sizes: number[];
}

async function catalogue() {
  return api.get<CatalogueEntry[]>("/checklists/catalogue");
}

async function importCatalogue(platformId: number, size: number) {
  return api.post<Checklist>(`/checklists/catalogue/${platformId}`, { size });
}

export default { list, create, update, remove, compare, catalogue, importCatalogue };
