// useGuideGate (rommking): a new user reads the RomKing guide and confirms it
// before using the app. The confirmation is a per-user UI setting, so it is
// stored on the account and asked for once, on any device. Existing users
// were marked as done when this shipped.
import { storeToRefs } from "pinia";
import { computed } from "vue";
import { useUISettings } from "@/composables/useUISettings";
import storeAuth from "@/stores/auth";

export function useGuideGate() {
  const { user } = storeToRefs(storeAuth());
  const { guideAcknowledged } = useUISettings();
  // Automated browsers (end-to-end tests) are never held at the guide.
  const automated = typeof navigator !== "undefined" && navigator.webdriver;

  const mustReadGuide = computed(() => {
    if (automated || !user.value) return false;
    const saved = (user.value.ui_settings ?? {}) as Record<string, unknown>;
    return saved.guideAcknowledged !== true && guideAcknowledged.value !== true;
  });

  function acknowledge(): void {
    // The UI settings watcher saves this to the account.
    guideAcknowledged.value = true;
  }

  return { mustReadGuide, acknowledge };
}
