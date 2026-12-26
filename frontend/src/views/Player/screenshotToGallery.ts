// rommking: EmulatorJS' "Take Screenshot" menu button only downloads the
// picture to the device. This also files it in the game's Screenshots
// gallery and, when the game has no cover at all, makes it the cover, so
// games no metadata source has art for get one from playing them.
import api from "@/services/api";
import screenshotApi from "@/services/api/screenshot";

type Notify = (key: "saved" | "cover" | "failed") => void;

type ScreenshotCallback = (blob: Blob, format: string) => void;

type Emulator = {
  screenshot: (
    callback: ScreenshotCallback,
    source?: string,
    format?: string,
    upscale?: number,
  ) => void;
  __rommGalleryScreenshots?: boolean;
};

function fileFor(blob: Blob, format: string, gameName: string): File {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const safe = gameName.replace(/[\\/:*?"<>|]+/g, " ").trim() || "screenshot";
  return new File([blob], `${safe} ${stamp}.${format || "png"}`, {
    type: blob.type || `image/${format || "png"}`,
  });
}

async function upload(
  file: File,
  romId: number,
  wantsCover: boolean,
  notify: Notify,
) {
  const [result] = await screenshotApi.uploadGalleryScreenshots({
    romId,
    filesToUpload: [file],
  });
  if (result?.status !== "fulfilled") {
    notify("failed");
    return;
  }
  if (wantsCover) {
    try {
      const form = new FormData();
      form.append("image", file);
      const { data } = await api.post<{ set: boolean }>(
        `/roms/${romId}/cover-if-missing`,
        form,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      if (data.set) {
        notify("cover");
        return;
      }
    } catch (error) {
      console.error("Could not use the screenshot as the cover", error);
    }
  }
  notify("saved");
}

/**
 * Makes the menu's Take Screenshot also upload to the game's gallery.
 *
 * Only the menu button calls `screenshot` with a callback alone; every
 * internal capture (save states, netplay) passes the source too, so those
 * are left untouched.
 */
export function sendMenuScreenshotsToGallery(
  emulator: Emulator | undefined,
  game: () => { id: number; name: string | null; hasCover: boolean },
  canSetCover: boolean,
  notify: Notify,
) {
  if (!emulator?.screenshot || emulator.__rommGalleryScreenshots) return;
  emulator.__rommGalleryScreenshots = true;
  const original = emulator.screenshot.bind(emulator);
  emulator.screenshot = (callback, ...rest) => {
    if (rest.length > 0) {
      original(callback, ...rest);
      return;
    }
    original((blob, format) => {
      callback(blob, format);
      const { id, name, hasCover } = game();
      void upload(
        fileFor(blob, format, name ?? ""),
        id,
        canSetCover && !hasCover,
        notify,
      ).catch(() => notify("failed"));
    });
  };
}
