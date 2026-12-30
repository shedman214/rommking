import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

const mode = ref("auto");
const day = ref("07:00");
const night = ref("19:00");

vi.mock("@/composables/useUserLocalStorage", () => ({
  useUserLocalStorage: (key: string) => {
    if (key === "settings.themeDayStart") return day;
    if (key === "settings.themeNightStart") return night;
    return mode;
  },
}));

afterEach(async () => {
  mode.value = "auto";
  await nextTick();
  vi.useRealTimers();
});

describe("useThemeMode schedule", () => {
  it("updates without reload and honors manual overrides", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 30, 6, 59, 50));
    mode.value = "schedule";
    const { useThemeMode } = await import("./index");
    const { isDark, isLight } = useThemeMode();
    expect(isDark.value).toBe(true);

    vi.advanceTimersByTime(15_000);
    expect(isLight.value).toBe(true);

    night.value = "07:01";
    await nextTick();
    vi.advanceTimersByTime(60_000);
    expect(isDark.value).toBe(true);

    mode.value = "light";
    await nextTick();
    expect(isLight.value).toBe(true);
  });
});
