import { useUserLocalStorage } from "@/composables/useUserLocalStorage";

export type StreamQuality = "auto" | "smooth" | "sharp";

export const STREAM_QUALITY_BITRATE: Record<StreamQuality, number | null> = {
  auto: null,
  smooth: 3000,
  sharp: 14000,
};

export function useStreamQuality() {
  return useUserLocalStorage<StreamQuality>("romm:v2:stream:quality", "auto");
}
