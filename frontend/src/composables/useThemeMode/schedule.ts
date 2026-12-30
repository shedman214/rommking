export type ThemeMode = "auto" | "dark" | "light" | "schedule";

export const THEME_DAY_START = {
  key: "settings.themeDayStart",
  default: "07:00",
};
export const THEME_NIGHT_START = {
  key: "settings.themeNightStart",
  default: "19:00",
};

export function isThemeTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function minutesSinceMidnight(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
}

export function normalizeThemeSchedule(day: unknown, night: unknown) {
  if (!isThemeTime(day) || !isThemeTime(night) || day === night) {
    return { day: THEME_DAY_START.default, night: THEME_NIGHT_START.default };
  }
  return { day, night };
}

/** Light lasts from day start until night start, including overnight. */
export function resolveDarkTheme(
  mode: string,
  systemDark: boolean,
  now: Date,
  dayStart: unknown,
  nightStart: unknown,
): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  if (mode !== "schedule") return systemDark;

  const { day, night } = normalizeThemeSchedule(dayStart, nightStart);
  const start = minutesSinceMidnight(day);
  const end = minutesSinceMidnight(night);
  const current = now.getHours() * 60 + now.getMinutes();
  const light =
    start < end
      ? current >= start && current < end
      : current >= start || current < end;
  return !light;
}
