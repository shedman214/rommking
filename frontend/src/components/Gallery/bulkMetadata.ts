import type { ManualMetadata } from "@/__generated__";
import type { SimpleRom } from "@/stores/roms";
import { RELEASE_TYPES } from "@/utils/releaseTypes";

export const BULK_EDIT_LIMIT = 100;
export const BULK_FIELDS = [
  { id: "genres", label: "rom.genres" },
  { id: "franchises", label: "rom.franchises" },
  { id: "companies", label: "rom.companies" },
  { id: "publishers", label: "rom.publishers" },
  { id: "developers", label: "rom.developers" },
  { id: "game_modes", label: "rom.game-modes" },
  { id: "age_ratings", label: "rom.age-ratings" },
  { id: "release_types", label: "rom.release-types" },
] as const;

export type BulkField = (typeof BULK_FIELDS)[number]["id"];
export type BulkOperation = "keep" | "add" | "remove" | "replace";
export type BulkEdits = Partial<
  Record<BulkField, { operation: BulkOperation; values: string[] }>
>;

export interface FieldChange {
  field: BulkField;
  before: string[];
  after: string[];
}

export interface BulkPlan {
  rom: SimpleRom;
  changes: FieldChange[];
  metadata: ManualMetadata;
}

function clean(values: readonly string[]): string[] {
  const unique = new Map<string, string>();
  for (const value of values) {
    const trimmed = value.trim();
    const key = trimmed.toLowerCase();
    if (key && !unique.has(key)) unique.set(key, trimmed);
  }
  return [...unique.values()];
}

export function fieldValues(rom: SimpleRom, field: BulkField): string[] {
  return clean(
    field === "release_types"
      ? rom.release_types
      : (rom.metadatum?.[field] ?? []),
  );
}

export function sameValues(
  a: readonly string[],
  b: readonly string[],
): boolean {
  const sorted = [...b].sort();
  return (
    a.length === b.length && [...a].sort().every((v, i) => v === sorted[i])
  );
}

export function sharedValues(
  roms: readonly SimpleRom[],
  field: BulkField,
): string[] | null {
  const first = roms[0] ? fieldValues(roms[0], field) : [];
  return roms.every((rom) => sameValues(first, fieldValues(rom, field)))
    ? first
    : null;
}

export function validEdits(edits: BulkEdits): boolean {
  const active = Object.values(edits).filter(
    (edit) => edit.operation !== "keep",
  );
  return (
    active.length > 0 &&
    active.every(
      (edit) => edit.operation === "replace" || clean(edit.values).length > 0,
    )
  );
}

export function planBulkMetadata(rom: SimpleRom, edits: BulkEdits): BulkPlan {
  const metadata = { ...rom.manual_metadata };
  const changes: FieldChange[] = [];
  for (const { id: field } of BULK_FIELDS) {
    const edit = edits[field];
    if (!edit || edit.operation === "keep") continue;
    const before = fieldValues(rom, field);
    const wanted = clean(
      field === "age_ratings"
        ? edit.values.map((value) => value.replace(" - ", ":"))
        : edit.values,
    );
    const removed = new Set(wanted.map((value) => value.toLowerCase()));
    const after =
      edit.operation === "add"
        ? clean([...before, ...wanted])
        : edit.operation === "remove"
          ? before.filter((value) => !removed.has(value.toLowerCase()))
          : wanted;
    if (sameValues(before, after)) continue;
    if (field === "release_types") {
      const known = RELEASE_TYPES.filter((value) => after.includes(value));
      if (known.length !== after.length) continue;
      metadata.release_types = known;
    } else {
      metadata[field] = after;
    }
    changes.push({ field, before, after });
  }
  return { rom, changes, metadata };
}

export function previewStillCurrent(
  plan: BulkPlan,
  latest: SimpleRom,
): boolean {
  return plan.changes.every(({ field, before }) =>
    sameValues(before, fieldValues(latest, field)),
  );
}
