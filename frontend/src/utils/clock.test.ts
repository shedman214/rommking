import { afterEach, describe, expect, it } from "vitest";
import { CLOCK_24_KEY, is24HourClock, withClock } from "@/utils/clock";
import { formatPlayTime } from "@/utils/time";

describe("clock", () => {
  afterEach(() => localStorage.clear());

  it("keeps the locale clock by default", () => {
    expect(is24HourClock()).toBe(false);
    expect(withClock({ timeStyle: "short" })).toEqual({ timeStyle: "short" });
  });

  it("uses a 24-hour clock when chosen", () => {
    localStorage.setItem(CLOCK_24_KEY, "true");
    expect(is24HourClock()).toBe(true);
    const at = new Date(2026, 11, 28, 19, 56);
    const text = at.toLocaleTimeString("en-US", withClock());
    expect(text).toContain("19:56");
    expect(text).not.toMatch(/PM/);
  });
});

describe("formatPlayTime", () => {
  it("formats hours and minutes", () => {
    expect(formatPlayTime(0)).toBeNull();
    expect(formatPlayTime(23 * 60_000)).toBe("23 min");
    expect(formatPlayTime(120 * 60_000)).toBe("2 h");
    expect(formatPlayTime((36 * 60 + 40) * 60_000)).toBe("36 h 40 min");
  });
});
