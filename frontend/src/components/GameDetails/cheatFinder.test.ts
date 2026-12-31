import { describe, expect, it } from "vitest";
import { parseCheatFile, providerSearch, sourceLink } from "./cheatFinder";

describe("cheat finder", () => {
  it("builds searches using only public game metadata", () => {
    const url = new URL(
      providerSearch("ign.com", "Game & Test", "SNES", "USA"),
    );
    expect(url.searchParams.get("q")).toBe(
      "Game & Test SNES USA cheats site:ign.com",
    );
  });

  it("accepts only HTTPS links to supported sources", () => {
    expect(sourceLink("https://www.ign.com/wikis/test")).toBe(
      "https://www.ign.com/wikis/test",
    );
    for (const value of [
      "javascript:alert(1)",
      "https://ign.com.evil.test/",
      "https://ign.com@evil.test/",
      "http://gamehacking.org/",
      "https://github.com/other/repo",
    ]) {
      expect(sourceLink(value)).toBeNull();
    }
    expect(
      sourceLink("https://github.com/libretro/libretro-database/tree/master"),
    ).not.toBeNull();
  });

  it("reads explicit RetroArch code references, ignoring enabled flags and duplicates", () => {
    expect(
      parseCheatFile(
        "game.cht",
        'cheat0_desc = "Lives"\ncheat0_code = "EXAMPLE"\ncheat0_enable = true\ncheat1_desc = "Duplicate"\ncheat1_code = "EXAMPLE"',
      ),
    ).toEqual([{ title: "Lives", code: "EXAMPLE", format: "RetroArch" }]);
  });

  it("groups PCSX2 patch references without executing them", () => {
    expect(
      parseCheatFile(
        "game.pnach",
        "// Example\npatch=1,EE,00000000,word,00000000",
      ),
    ).toEqual([
      {
        title: "Example",
        code: "patch=1,EE,00000000,word,00000000",
        format: "PCSX2",
      },
    ]);
  });

  it("rejects unsupported, empty and oversized inputs", () => {
    expect(() => parseCheatFile("game.exe", "foo")).toThrow();
    expect(() => parseCheatFile("game.cht", "cheat0_enable = true")).toThrow();
    expect(() => parseCheatFile("game.cht", "x".repeat(131073))).toThrow();
  });
});
