// rommking: Metadata Manager phase 2 — change history and undo, suggestions
// for missing metadata, and a backup of every game's own metadata.
import api from "@/services/api";

export type MetadataValue = string[] | string | number | null;

export interface MetadataChange {
  id: number;
  occurred_at: string | null;
  actor_name: string | null;
  rom_id: number | null;
  rom_name: string | null;
  fields: string[];
  before: Record<string, MetadataValue> | null;
  after: Record<string, MetadataValue> | null;
  source: "edit" | "undo" | "suggestion" | "import";
  undo_of: number | null;
  truncated: boolean;
  undone: boolean;
}

export const SUGGESTION_FIELDS = [
  "genres",
  "franchises",
  "developers",
  "publishers",
  "game_modes",
  "age_ratings",
] as const;
export type SuggestionField = (typeof SUGGESTION_FIELDS)[number];

export interface MetadataSuggestion {
  id: number;
  name: string;
  platform: string;
  field: SuggestionField;
  values: string[];
  reason: "same-game" | "series";
  donor: string;
  donor_platform: string;
  donors: number;
}

export interface MetadataBackup {
  format: string;
  version: number;
  exported_at?: string;
  games: {
    id?: number;
    platform_slug: string;
    fs_name: string;
    name?: string;
    manual_metadata: Record<string, unknown>;
  }[];
}

export interface ImportResult {
  games: number;
  matched: number;
  changed: number;
  unchanged: number;
  unmatched: number;
  invalid: number;
  applied: number;
  items: { id: number; name: string; platform: string; fields: string[] }[];
  unmatched_names: string[];
}

async function history(limit = 100): Promise<MetadataChange[]> {
  const { data } = await api.get<{ items: MetadataChange[] }>(
    "/metadata-manager/history",
    { params: { limit } },
  );
  return data.items;
}

async function undo(id: number) {
  return (
    await api.post<{ rom_id: number; fields: string[] }>(
      `/metadata-manager/history/${id}/undo`,
    )
  ).data;
}

async function suggestions(field: SuggestionField) {
  return (
    await api.get<{
      field: SuggestionField;
      count: number;
      items: MetadataSuggestion[];
    }>("/metadata-manager/suggestions", { params: { field } })
  ).data;
}

async function applySuggestions(
  items: { rom_id: number; field: SuggestionField; values: string[] }[],
) {
  return (
    await api.post<{ saved: number; skipped: number }>(
      "/metadata-manager/suggestions/apply",
      { items },
    )
  ).data;
}

async function exportBackup(): Promise<MetadataBackup> {
  return (await api.get<MetadataBackup>("/metadata-manager/export")).data;
}

async function importBackup(backup: MetadataBackup, apply: boolean) {
  return (
    await api.post<ImportResult>("/metadata-manager/import", backup, {
      params: { apply },
    })
  ).data;
}

export default {
  history,
  undo,
  suggestions,
  applySuggestions,
  exportBackup,
  importBackup,
};
