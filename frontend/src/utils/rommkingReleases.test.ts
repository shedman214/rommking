import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  entryScriptPath,
  MAX_UNSEEN,
  parseReleases,
  type RomkingRelease,
  unseenReleases,
} from "./rommkingReleases";

const rel = (id: string): RomkingRelease => ({
  id,
  date: "2026-12-31",
  title: `Release ${id}`,
});
const list = ["7", "6", "5", "4", "3", "2", "1"].map(rel);

describe("unseenReleases", () => {
  it("shows nothing once the latest was acknowledged", () => {
    expect(unseenReleases(list, "7")).toEqual([]);
  });

  it("shows every release newer than the acknowledged one", () => {
    expect(unseenReleases(list, "5").map((r) => r.id)).toEqual(["7", "6"]);
  });

  it("shows only the latest to someone new or with an unknown id", () => {
    expect(unseenReleases(list, "").map((r) => r.id)).toEqual(["7"]);
    expect(unseenReleases(list, "gone").map((r) => r.id)).toEqual(["7"]);
  });

  it("caps a long absence", () => {
    expect(unseenReleases(list, "1")).toHaveLength(MAX_UNSEEN);
  });

  it("copes with no notes", () => {
    expect(unseenReleases([], "1")).toEqual([]);
  });
});

describe("parseReleases", () => {
  it("drops malformed entries", () => {
    const parsed = parseReleases([
      rel("2"),
      { id: 3 },
      { ...rel("1"), fixed: ["ok", 5] },
      "nope",
    ]);
    expect(parsed.map((r) => r.id)).toEqual(["2"]);
    expect(parseReleases({})).toEqual([]);
  });

  it("keeps pictures and links on this server only", () => {
    const ok = {
      ...rel("4"),
      emoji: "✨",
      images: [{ src: "/rommking-releases/a.webp", alt: "A" }],
      links: [{ label: "Guide", to: "/guide#start" }],
    };
    const parsed = parseReleases([
      ok,
      { ...rel("3"), images: [{ src: "https://x.test/a.png", alt: "A" }] },
      { ...rel("2"), links: [{ label: "x", to: "//x.test" }] },
      { ...rel("1"), links: [{ label: "x" }] },
    ]);
    expect(parsed).toEqual([ok]);
  });

  // The shipped notes must parse, newest first, with unique ids.
  it("accepts the shipped release notes", () => {
    const raw = JSON.parse(
      readFileSync(resolve("public/rommking-releases.json"), "utf-8"),
    );
    const parsed = parseReleases(raw);
    expect(parsed.length).toBe(raw.length);
    expect(parsed.length).toBeGreaterThan(0);
    expect(new Set(parsed.map((r) => r.id)).size).toBe(parsed.length);
    const dates = parsed.map((r) => r.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    // Every picture a release names is shipped with the app.
    for (const image of parsed.flatMap((r) => r.images ?? [])) {
      expect(existsSync(resolve(`public${image.src}`))).toBe(true);
    }
  });
});

describe("entryScriptPath", () => {
  it("finds the module entry of a built page", () => {
    const html =
      '<script src="/registerSW.js"></script>' +
      '<script type="module" crossorigin src="/assets/index-AbC123.js"></script>';
    expect(entryScriptPath(html)).toBe("/assets/index-AbC123.js");
  });

  it("returns null when there is none", () => {
    expect(entryScriptPath("<html></html>")).toBeNull();
  });
});
