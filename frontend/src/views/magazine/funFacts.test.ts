import { describe, expect, it } from "vitest";
import { FUN_FACTS, factsForWeek, weekKey, type FunFact } from "./funFacts";

const ALL = new Set(FUN_FACTS.map((f) => f.platform));

describe("weekKey", () => {
  it("returns the Monday that starts the UTC week", () => {
    expect(weekKey(new Date("2026-12-30T12:00:00Z"))).toBe("2026-12-28");
    expect(weekKey(new Date("2026-12-28T00:00:00Z"))).toBe("2026-12-28");
    expect(weekKey(new Date("2027-01-03T23:59:59Z"))).toBe("2026-12-28");
    expect(weekKey(new Date("2027-01-04T00:00:00Z"))).toBe("2027-01-04");
  });
});

describe("factsForWeek", () => {
  it("stays the same all week and changes the next week", () => {
    const ids = (d: string) =>
      factsForWeek(FUN_FACTS, ALL, new Date(d)).map((f) => f.id);
    const monday = ids("2026-12-28T01:00:00Z");
    expect(ids("2027-01-03T22:00:00Z")).toEqual(monday);
    const weeks = ["2027-01-04", "2027-01-11", "2027-01-18"].map((d) =>
      ids(`${d}T12:00:00Z`).join(),
    );
    expect(weeks.some((w) => w !== monday.join())).toBe(true);
  });

  it("picks two game facts and one console fact", () => {
    const picked = factsForWeek(FUN_FACTS, ALL, new Date("2026-12-30"));
    expect(picked).toHaveLength(3);
    expect(picked.filter((f) => f.game)).toHaveLength(2);
    expect(picked.filter((f) => !f.game)).toHaveLength(1);
  });

  it("only uses consoles the library holds", () => {
    const picked = factsForWeek(FUN_FACTS, new Set(["n64"]), new Date());
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.every((f) => f.platform === "n64")).toBe(true);
  });

  it("fills up from what is left when one kind runs short", () => {
    const facts: FunFact[] = ["a", "b", "c"].map((id) => ({
      id,
      platform: "gb",
      emoji: "x",
      fact: id,
      link: "https://en.wikipedia.org/wiki/Game_Boy",
      video: id,
    }));
    expect(factsForWeek(facts, new Set(["gb"]), new Date())).toHaveLength(3);
  });

  it("returns nothing for an empty library", () => {
    expect(factsForWeek(FUN_FACTS, new Set(), new Date())).toEqual([]);
  });
});

describe("FUN_FACTS", () => {
  it("has unique ids and Wikipedia links", () => {
    expect(new Set(FUN_FACTS.map((f) => f.id)).size).toBe(FUN_FACTS.length);
    for (const fact of FUN_FACTS) {
      expect(fact.link).toMatch(/^https:\/\/en\.wikipedia\.org\/wiki\/\S+$/);
      expect(fact.video.trim()).not.toBe("");
      expect(fact.fact).not.toMatch(/\u2014/);
    }
  });
});
