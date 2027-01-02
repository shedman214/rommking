import { describe, expect, it } from "vitest";
import type { GameUpdate } from "@/services/api/gameUpdates";
import {
  newestUpdate,
  parseNotes,
  seenUpdateKey,
  updateToAnnounce,
} from "./gameUpdates";

function update(id: number, released: string, created: string): GameUpdate {
  return {
    id,
    rom_id: 7,
    version: `v${id}`,
    title: "",
    notes: [],
    released_on: released,
    created_at: created,
  };
}

const older = update(1, "2026-12-20", "2026-12-20T10:00:00Z");
const newer = update(2, "2027-01-01", "2027-01-01T18:00:00Z");

describe("game updates", () => {
  it("keys the seen marker by player and game", () => {
    expect(seenUpdateKey(3, 7)).toBe("romking:game-update-seen:3:7");
  });

  it("picks the newest release, then the newest entry", () => {
    expect(newestUpdate([older, newer])?.id).toBe(2);
    const sameDay = update(3, "2027-01-01", "2027-01-01T19:00:00Z");
    expect(newestUpdate([sameDay, newer])?.id).toBe(3);
    expect(newestUpdate([])).toBeNull();
  });

  it("announces an update newer than the one last shown", () => {
    expect(updateToAnnounce([older, newer], 1, null)?.id).toBe(2);
    expect(updateToAnnounce([older, newer], 2, null)).toBeNull();
  });

  it("announces to earlier players only", () => {
    expect(
      updateToAnnounce([newer], null, "2026-12-31T12:00:00Z")?.id,
    ).toBe(2);
    expect(updateToAnnounce([newer], null, "2027-01-02T12:00:00Z")).toBeNull();
    expect(updateToAnnounce([newer], null, null)).toBeNull();
    expect(updateToAnnounce([], null, "2026-12-31T12:00:00Z")).toBeNull();
  });

  it("turns pasted notes into one change per line", () => {
    expect(parseNotes("- New QBs\n\n* Coin toss fix\n2) Faster menus\n")).toEqual(
      ["New QBs", "Coin toss fix", "Faster menus"],
    );
  });
});
