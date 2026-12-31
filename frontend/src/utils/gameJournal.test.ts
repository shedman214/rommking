import { describe, expect, it } from "vitest";
import type { UserNoteSchema } from "@/__generated__";
import {
  filterGameNotes,
  journalKind,
  journalTag,
  nextJournalTitle,
  visibleGameNotes,
} from "./gameJournal";

function note(
  id: number,
  userId: number,
  publicNote = false,
  tags: string[] = [],
): UserNoteSchema {
  return {
    id,
    title: `Note ${id}`,
    content: id === 1 ? "Find the hidden key" : "Boss fight",
    is_public: publicNote,
    tags,
    user_id: userId,
    username: "player",
    created_at: `2026-12-0${id}T00:00:00Z`,
    updated_at: "2026-12-31T00:00:00Z",
  };
}
const notes = [
  note(1, 1, false, [journalTag("session")]),
  note(2, 1),
  note(3, 1, false, [journalTag("milestone")]),
  note(4, 2),
  note(5, 2, true, [journalTag("review")]),
];

describe("game journal", () => {
  it("never includes another user's private notes, even in stale data", () => {
    expect(visibleGameNotes(notes, 1).map((n) => n.id)).toEqual([1, 2, 3, 5]);
    expect(visibleGameNotes(notes, undefined).map((n) => n.id)).toEqual([5]);
  });
  it("only shows the current user's tagged entries, newest created first", () => {
    expect(
      filterGameNotes(notes, 1, { journalOnly: true, search: "" }).map(
        (n) => n.id,
      ),
    ).toEqual([3, 1]);
  });
  it("searches visible note titles and content without changing visibility", () => {
    expect(
      filterGameNotes(notes, 1, {
        journalOnly: true,
        search: " HIDDEN KEY ",
      }).map((n) => n.id),
    ).toEqual([1]);
    expect(
      filterGameNotes(notes, 1, { journalOnly: false, search: "Note 4" }),
    ).toEqual([]);
    expect(
      filterGameNotes(notes, 1, { journalOnly: false, search: "note 5" }).map(
        (n) => n.id,
      ),
    ).toEqual([5]);
  });
  it("recognizes exact journal tags only", () => {
    expect(journalKind({ tags: [journalTag("review")] })).toBe("review");
    expect(
      journalKind({ tags: ["review", "romking-journal:unknown"] }),
    ).toBeUndefined();
  });
  it("generates a unique dated title without overwriting", () => {
    expect(
      nextJournalTitle("Session 12/31/2026", [
        "Session 12/31/2026",
        "Session 12/31/2026 (2)",
      ]),
    ).toBe("Session 12/31/2026 (3)");
  });
});
