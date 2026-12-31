import { describe, expect, it } from "vitest";
import {
  achievementCount,
  deadline,
  parseRules,
  playMinutes,
  readChallenge,
  type Challenge,
} from "./challenge";

const start = Date.parse("2026-01-01T00:00:00Z");
const challenge: Challenge = {
  id: "challenge-1",
  name: "Family challenge",
  target: "game",
  selection: "12",
  goal: "achievements",
  amount: 5,
  days: 7,
  start,
  romIds: [12],
  finished: [],
};

describe("personal game challenges", () => {
  it("imports only rules and rejects malformed or oversized goals", () => {
    expect(parseRules(JSON.stringify(challenge))).toEqual({
      name: challenge.name,
      target: "game",
      selection: "12",
      goal: "achievements",
      amount: 5,
      days: 7,
    });
    expect(parseRules(JSON.stringify({ ...challenge, amount: 0 }))).toBeNull();
    expect(parseRules(JSON.stringify({ ...challenge, days: 365 }))).toBeNull();
    expect(readChallenge({ ...challenge, romIds: [12, 12] })).toBeNull();
    expect(readChallenge(challenge)).toEqual(challenge);
  });
  it("counts only unique first unlocks during the challenge", () => {
    const item = { id: "badge", ra_id: 4, date: "2026-01-02T00:00:00Z" };
    expect(
      achievementCount(
        [
          item,
          item,
          {
            ...item,
            ra_id: 5,
            date: "2025-12-31T00:00:00Z",
            date_hardcore: item.date,
          },
          { ...item, ra_id: 6, date: "2026-01-08T00:00:00Z" },
        ],
        challenge,
        deadline(challenge),
      ),
    ).toBe(1);
  });
  it("clips sessions at the deadline and excludes hidden games and duplicates", () => {
    const session = {
      id: 1,
      user_id: 1,
      device_id: null,
      rom_id: 12,
      save_slot: null,
      start_time: "2026-01-07T23:50:00Z",
      end_time: "2026-01-08T00:20:00Z",
      duration_ms: 1800000,
      created_at: "",
      updated_at: "",
    };
    expect(
      playMinutes(
        [session, session, { ...session, id: 2, rom_id: 13 }],
        challenge,
        new Set([12]),
        deadline(challenge),
      ),
    ).toBe(10);
  });
});
