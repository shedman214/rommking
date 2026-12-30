// Shared theme state for the root and theme-aware components.
import {
  useEventListener,
  useIntervalFn,
  usePreferredDark,
} from "@vueuse/core";
import { computed, ref, watch, type ComputedRef } from "vue";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import {
  resolveDarkTheme,
  THEME_DAY_START,
  THEME_NIGHT_START,
  type ThemeMode,
} from "./schedule";

const themeSetting = useUserLocalStorage<ThemeMode>("settings.theme", "dark");
const dayStart = useUserLocalStorage(
  THEME_DAY_START.key,
  THEME_DAY_START.default,
);
const nightStart = useUserLocalStorage(
  THEME_NIGHT_START.key,
  THEME_NIGHT_START.default,
);
const systemPrefersDark = usePreferredDark();
const now = ref(new Date());

function updateClock() {
  if (themeSetting.value === "schedule") now.value = new Date();
}
const { pause, resume } = useIntervalFn(updateClock, 15_000, {
  immediate: false,
});

watch(
  [themeSetting, dayStart, nightStart],
  ([mode]) => {
    if (mode === "schedule") {
      updateClock();
      resume();
    } else {
      pause();
    }
  },
  { immediate: true },
);
useEventListener("focus", updateClock);
if (typeof document !== "undefined") {
  useEventListener(document, "visibilitychange", updateClock);
}

const isDark = computed(() =>
  resolveDarkTheme(
    themeSetting.value,
    systemPrefersDark.value,
    now.value,
    dayStart.value,
    nightStart.value,
  ),
);
const isLight = computed(() => !isDark.value);

export function useThemeMode(): {
  isLight: ComputedRef<boolean>;
  isDark: ComputedRef<boolean>;
} {
  return { isLight, isDark };
}
