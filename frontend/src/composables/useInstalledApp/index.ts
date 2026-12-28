// rommking: whether RomKing runs as an installed app (Edge/Chrome "Install
// app", Android home-screen app, iPhone home-screen app). Those windows have
// no browser toolbar, so the top nav adds its own Back and Reload buttons.
import { useMediaQuery } from "@vueuse/core";
import { computed } from "vue";

const displayModeApp = useMediaQuery(
  "(display-mode: standalone), (display-mode: window-controls-overlay), (display-mode: fullscreen)",
);

export function isIosStandalone(): boolean {
  return (
    typeof navigator !== "undefined" &&
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function useInstalledApp() {
  return {
    installedApp: computed(() => displayModeApp.value || isIosStandalone()),
  };
}
