// Exact duplicate ROMs: byte-identical copies of one file on a platform.
import api from "@/services/api";

export interface ExactDuplicate {
  rom_id: number;
  fs_name: string;
  /** How the files match: `sha1`, `md5` or `crc+size`. */
  match: string;
  ra_id?: number | null;
}

export interface MergeResult {
  moved: Record<string, number>;
  deleted: { successful_items: number; failed_ids: number[]; errors: string[] };
}

async function getExactDuplicates(romId: number) {
  return api.get<ExactDuplicate[]>(`/roms/${romId}/exact-duplicates`);
}

async function getDuplicateGroups() {
  return api.get<number[][]>(`/duplicates/exact`);
}

/** Move `romId`'s saves, states, notes and play data onto `targetId`, then
 *  remove `romId` from the library (and its file only when asked). */
async function mergeInto(romId: number, targetId: number, deleteFile: boolean) {
  return api.post<MergeResult>(`/roms/${romId}/merge-into/${targetId}`, {
    delete_file: deleteFile,
  });
}

export default { getExactDuplicates, getDuplicateGroups, mergeInto };
