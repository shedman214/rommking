import { describe, expect, it } from "vitest";
import type { Wrapped } from "@/services/api/wrapped";
import { wrappedCsv, wrappedCsvFilename } from "./wrappedCsv";

const report: Wrapped = {
  year: 2026,
  month: 0,
  years: [2026],
  total_ms: 3600001,
  games: 1,
  sessions: 2,
  days_played: 1,
  best_streak: 1,
  current_streak: 3,
  avg_session_ms: 1800000,
  longest_session: null,
  top_games: [
    {
      rom: { id: 2, name: ' =SUM(1,2) "Game"', platform: "NES", cover: null },
      ms: 3600001,
      sessions: 2,
    },
  ],
  top_platforms: [{ name: "+Console", ms: 3600001 }],
  weekday_ms: [3600001, 0, 0, 0, 0, 0, 0],
  month_ms: [3600001, ...Array<number>(11).fill(0)],
  hour_ms: [3600001, ...Array<number>(23).fill(0)],
  daily_ms: [{ date: "2026-01-05", ms: 3600001 }],
};

describe("Wrapped CSV", () => {
  it("exports exact stats, safe names and labeled UTC buckets", () => {
    const csv = wrappedCsv(report);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"summary","playtime","","","",3600001,"ms"');
    expect(csv).toContain(
      '"summary","current_streak_all_time","","","",3,"days"',
    );
    expect(csv).toContain(
      `"top_games","playtime","' =SUM(1,2) ""Game""","NES","",3600001,"ms"`,
    );
    expect(csv).toContain(
      `"top_platforms","playtime","","'+Console","",3600001,"ms"`,
    );
    expect(csv).toContain(
      '"daily_utc","playtime","","","2026-01-05",3600001,"ms"',
    );
    expect(csv).toContain(
      '"weekday_utc","playtime","","","Monday",3600001,"ms"',
    );
    expect(csv).toContain('"hour_utc","playtime","","","00:00",3600001,"ms"');
    expect(csv).toContain(
      '"month_utc","playtime","","","2026-01",3600001,"ms"',
    );
    expect(wrappedCsvFilename(report)).toBe("romking-stats-2026.csv");
  });

  it("uses the selected month and does not export the whole-year chart", () => {
    const month = { ...report, month: 1 };
    expect(wrappedCsv(month)).toContain('"2026-01","summary"');
    expect(wrappedCsv(month)).not.toContain('"month_utc"');
    expect(wrappedCsvFilename(month)).toBe("romking-stats-2026-01.csv");
  });

  it("supports zero playtime and an unattributed longest session", () => {
    const empty = {
      ...report,
      total_ms: 0,
      longest_session: null,
      top_games: [],
      top_platforms: [],
      daily_ms: [],
    };
    expect(wrappedCsv(empty)).toContain('"summary","playtime","","","",0,"ms"');
    expect(wrappedCsv(empty)).not.toContain('"longest_session"');
    expect(
      wrappedCsv({ ...report, longest_session: { ms: 42, rom: null } }),
    ).toContain('"summary","longest_session","","","",42,"ms"');
  });
});
