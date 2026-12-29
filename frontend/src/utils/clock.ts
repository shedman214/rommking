// Clock (rommking): the "24-hour clock" setting for every date-and-time shown
// in the app. Read straight from the user's stored setting so plain helpers
// and islands can use it without the settings composable.
import { userStorage } from "@/composables/useUserLocalStorage";

export const CLOCK_24_KEY = "settings.clock24";

/** Whether the user picked the 24-hour clock (19:56 instead of 7:56 PM). */
export function is24HourClock(): boolean {
  try {
    return userStorage.getItem(CLOCK_24_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Date/time format options with the user's clock applied. With the setting
 * off the locale's usual clock is kept.
 */
export function withClock(
  options: Intl.DateTimeFormatOptions = {},
): Intl.DateTimeFormatOptions {
  return is24HourClock() ? { ...options, hourCycle: "h23" } : options;
}
