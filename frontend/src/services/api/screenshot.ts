import type { AxiosProgressEvent } from "axios";
import type {
  Body_add_screenshot_api_screenshots_post as AddScreenshotInput,
  DetailedRomSchema,
  MemoryPageSchema,
  ScreenshotSchema,
} from "@/__generated__";
import api from "@/services/api";
import storeUpload from "@/stores/upload";
import { errorMessage } from "@/utils/errorMessage";
import { buildFormInput } from "@/utils/formData";
import { toError } from "@/utils/toError";

export const screenshotApi = api;

type ScreenshotUploadInput = AddScreenshotInput & {
  screenshotFile: File;
};

async function uploadScreenshots({
  rom,
  screenshotsToUpload,
  emulator,
}: {
  rom: DetailedRomSchema;
  screenshotsToUpload: ScreenshotUploadInput[];
  emulator?: string;
}) {
  const promises = screenshotsToUpload.map(({ screenshotFile }) => {
    const formData = buildFormInput<ScreenshotUploadInput>([
      ["screenshotFile", screenshotFile],
    ]);

    return new Promise<ScreenshotSchema>((resolve, reject) => {
      api
        .post("/screenshots", formData, {
          headers: {
            "Content-Type": "multipart/form-data",
          },
          params: { rom_id: rom.id, emulator },
        })
        .then(({ data }) => {
          resolve(data);
        })
        .catch(reject);
    });
  });

  return Promise.allSettled(promises);
}

// ---------- v2 per-user gallery screenshots ----------
// Mirrors the soundtrack upload flow (upload-store progress + allSettled).
async function uploadGalleryScreenshots({
  romId,
  filesToUpload,
}: {
  romId: number;
  filesToUpload: File[];
}) {
  const uploadStore = storeUpload();

  const promises = filesToUpload.map((file) => {
    const formData = new FormData();
    formData.append("screenshotFile", file);

    uploadStore.start(file.name);
    return new Promise<ScreenshotSchema>((resolve, reject) => {
      api
        .post<ScreenshotSchema>("/screenshots", formData, {
          headers: { "Content-Type": "multipart/form-data" },
          params: { rom_id: romId },
          onUploadProgress: (progressEvent: AxiosProgressEvent) => {
            uploadStore.update(file.name, progressEvent);
          },
        })
        .then(({ data }) => resolve(data))
        .catch((error) => {
          uploadStore.fail(file.name, errorMessage(error));
          reject(toError(error));
        });
    });
  });

  return Promise.allSettled(promises);
}

async function deleteScreenshot({ id }: { id: number }) {
  return api.delete(`/screenshots/${id}`);
}

async function setScreenshotVisibility({
  id,
  isPublic,
}: {
  id: number;
  isPublic: boolean;
}) {
  return api.put<ScreenshotSchema>(`/screenshots/${id}`, {
    is_public: isPublic,
  });
}

// ---------- rommking: Memories ----------
export type MemoryScope = "mine" | "community";
export type MemoryKind = "moment" | "achievement";

export interface MemoryQuery {
  scope: MemoryScope;
  platformId?: number | null;
  romId?: number | null;
  favorites?: boolean;
  kind?: MemoryKind | null;
  /** YYYY-MM-DD, inclusive. */
  since?: string | null;
  /** YYYY-MM-DD, inclusive. */
  until?: string | null;
  limit?: number;
  offset?: number;
}

async function getMemories(query: MemoryQuery): Promise<MemoryPageSchema> {
  const params: Record<string, string | number | boolean> = {
    scope: query.scope,
    limit: query.limit ?? 60,
    offset: query.offset ?? 0,
  };
  if (query.platformId) params.platform_id = query.platformId;
  if (query.romId) params.rom_id = query.romId;
  if (query.favorites) params.favorites = true;
  if (query.kind) params.kind = query.kind;
  if (query.since) params.since = query.since;
  if (query.until) params.until = query.until;
  const { data } = await api.get<MemoryPageSchema>("/screenshots/memories", {
    params,
  });
  return data;
}

async function setScreenshotFavorite({
  id,
  isFavorite,
}: {
  id: number;
  isFavorite: boolean;
}) {
  return api.put<ScreenshotSchema>(`/screenshots/${id}/favorite`, {
    is_favorite: isFavorite,
  });
}

/** Save a picture taken from a stream as a private memory of that game. */
async function uploadMemory({
  romId,
  image,
  kind,
  note,
}: {
  romId: number;
  image: Blob;
  kind: MemoryKind;
  note?: string;
}) {
  const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 18);
  const ext = image.type === "image/jpeg" ? "jpg" : "png";
  const formData = new FormData();
  formData.append("screenshotFile", image, `memory-${stamp}.${ext}`);
  formData.append("memory_kind", kind);
  if (note) formData.append("memory_note", note);
  const { data } = await api.post<ScreenshotSchema>("/screenshots", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    params: { rom_id: romId },
  });
  return data;
}

export default {
  getMemories,
  setScreenshotFavorite,
  uploadMemory,
  uploadScreenshots,
  uploadGalleryScreenshots,
  deleteScreenshot,
  setScreenshotVisibility,
};
