import { describe, expect, it } from "vitest";
import { normalizeThemeSchedule, resolveDarkTheme } from "./schedule";

const at = (hour: number, minute = 0) => new Date(2026, 11, 30, hour, minute);

describe("resolveDarkTheme", () => {
  it("preserves manual and system modes regardless of the schedule", () => {
    expect(resolveDarkTheme("dark", false, at(12), "07:00", "19:00")).toBe(
      true,
    );
    expect(resolveDarkTheme("light", true, at(23), "07:00", "19:00")).toBe(
      false,
    );
    expect(resolveDarkTheme("auto", true, at(12), "07:00", "19:00")).toBe(true);
    expect(resolveDarkTheme("auto", false, at(23), "07:00", "19:00")).toBe(
      false,
    );
  });

  it.each([
    [at(6, 59), true],
    [at(7), false],
    [at(18, 59), false],
    [at(19), true],
    [at(0), true],
  ])("switches at the configured boundaries (%s)", (now, expected) => {
    expect(resolveDarkTheme("schedule", false, now, "07:00", "19:00")).toBe(
      expected,
    );
  });

  it.each([
    [at(18, 59), true],
    [at(19), false],
    [at(0), false],
    [at(6, 59), false],
    [at(7), true],
  ])("supports a light period that wraps midnight (%s)", (now, expected) => {
    expect(resolveDarkTheme("schedule", true, now, "19:00", "07:00")).toBe(
      expected,
    );
  });

  it("uses safe defaults for invalid or equal times", () => {
    for (const [day, night] of [
      ["", "19:00"],
      ["24:00", "19:00"],
      ["07:00", "07:00"],
      ["07:00", "19:60"],
      [null, "19:00"],
    ]) {
      expect(normalizeThemeSchedule(day, night)).toEqual({
        day: "07:00",
        night: "19:00",
      });
    }
  });
});
