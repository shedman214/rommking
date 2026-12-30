import { describe, expect, it } from "vitest";
import { moveHomeRow, orderHomeRows } from "./homeRowOrder";

const rows = [
  { id: "recent", label: "Recently added" },
  { id: "platforms", label: "Platforms" },
  { id: "preview:1", label: "Smart collection" },
];

describe("home row order", () => {
  it("retains the default order without a preference", () => {
    expect(orderHomeRows([], rows)).toEqual(rows);
    expect(orderHomeRows(null, rows)).toEqual(rows);
  });

  it("ignores duplicates, invalid and removed rows and appends new rows", () => {
    const saved = ["platforms", "gone", "platforms", 1];
    expect(orderHomeRows(saved, rows)).toEqual([rows[1], rows[0], rows[2]]);
  });

  it("moves rows in both directions and ignores out-of-range moves", () => {
    const down = moveHomeRow(rows, 0, 2);
    const up = moveHomeRow(rows, 2, 0);
    const invalid = moveHomeRow(rows, 0, -1);
    expect(down).toEqual(["platforms", "preview:1", "recent"]);
    expect(up).toEqual(["preview:1", "recent", "platforms"]);
    expect(invalid).toEqual(["recent", "platforms", "preview:1"]);
  });
});
