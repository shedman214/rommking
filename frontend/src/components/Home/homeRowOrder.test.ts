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
    expect(
      orderHomeRows(["platforms", "gone", "platforms", 1], rows),
    ).toEqual([rows[1], rows[0], rows[2]]);
  });

  it("moves rows in both directions and ignores out-of-range moves", () => {
    expect(moveHomeRow(rows, 0, 2)).toEqual([
      "platforms",
      "preview:1",
      "recent",
    ]);
    expect(moveHomeRow(rows, 2, 0)).toEqual([
      "preview:1",
      "recent",
      "platforms",
    ]);
    expect(moveHomeRow(rows, 0, -1)).toEqual([
      "recent",
      "platforms",
      "preview:1",
    ]);
  });
});
