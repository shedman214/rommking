import { computed } from "vue";
import { useBreakpoint } from "@/composables/useBreakpoint";

export function isMobileSteamExportDevice(
  device: Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints">,
) {
  return (
    /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(device.userAgent) ||
    (device.platform === "MacIntel" && device.maxTouchPoints > 1)
  );
}

export function useSteamExportDesktop() {
  const { mdAndUp } = useBreakpoint();
  return computed(
    () =>
      mdAndUp.value &&
      typeof navigator !== "undefined" &&
      !isMobileSteamExportDevice(navigator),
  );
}
