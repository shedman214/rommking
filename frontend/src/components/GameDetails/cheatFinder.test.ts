import { describe, expect, it } from "vitest";
import {
  parseCheatFile,
  parseCheatPaste,
  pastedSource,
  providerSearch,
  sourceLink,
} from "./cheatFinder";

// The shape GameFAQs uses on a cheats page: a heading, then an Effect | Code
// table per section, with a note under some codes.
const GAMEFAQS_HTML = `
<h3>Mystery Gift Codes</h3>
<table class="contrib">
  <thead><tr><th>Effect</th><th>Code</th></tr></thead>
  <tbody>
    <tr><td>Pawmot - Level 20</td>
        <td>Y0AS0B1R1B1R1R1<br>(Expires February 28, 2025)</td></tr>
    <tr><td>Fuecoco with a Partner Ribbon</td>
        <td>909TEAMUP06</td></tr>
  </tbody>
</table>
<h3>Secrets</h3>
<table><tr><th>Unlockable</th><th>How to Unlock</th></tr>
  <tr><td>Shiny charm</td><td>Complete the Pokedex</td></tr></table>
<a href="https://gamefaqs.gamespot.com/switch/scarlet/cheats">GameFAQs</a>`;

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

  it("reads Effect and Code tables pasted from GameFAQs", () => {
    const cheats = parseCheatPaste(GAMEFAQS_HTML, "", "GameFAQs");
    expect(cheats).toEqual([
      {
        title: "Pawmot - Level 20",
        code: "Y0AS0B1R1B1R1R1\n(Expires February 28, 2025)",
        format: "GameFAQs",
      },
      {
        title: "Fuecoco with a Partner Ribbon",
        code: "909TEAMUP06",
        format: "GameFAQs",
      },
    ]);
    expect(pastedSource(GAMEFAQS_HTML)).toBe("GameFAQs");
    expect(pastedSource("<table></table>")).toBeNull();
  });

  it("does not run pasted scripts or keep markup", () => {
    const html = `<table><tr><th>Effect</th><th>Code</th></tr>
      <tr><td><img src=x onerror="window.hacked=1">Max <b>money</b></td>
      <td><script>window.hacked=1</script>AAAA-BBBB</td></tr></table>`;
    const [cheat] = parseCheatPaste(html, "", "Pasted");
    expect(cheat?.title).toBe("Max money");
    expect(cheat?.code).toContain("AAAA-BBBB");
    expect((window as { hacked?: number }).hacked).toBeUndefined();
  });

  it("reads tab-separated text when no table HTML is pasted", () => {
    const text = [
      "Codes",
      "Effect\tCode",
      "Infinite lives\t00C1-4F2A",
      "Infinite lives\t00C1-4F2A",
      "Level select\tUP UP DOWN",
    ].join("\n");
    expect(parseCheatPaste("", text, "Pasted")).toEqual([
      { title: "Infinite lives", code: "00C1-4F2A", format: "Pasted" },
      { title: "Level select", code: "UP UP DOWN", format: "Pasted" },
    ]);
  });

  it("rejects pastes without a code column, and oversized pastes", () => {
    expect(() => parseCheatPaste("<p>No cheats</p>", "hello", "x")).toThrow(
      "empty",
    );
    expect(() => parseCheatPaste("", "a".repeat(1024 * 1024 + 1), "x")).toThrow(
      "size",
    );
  });

  it("caps a paste at the import limit", () => {
    const rows = Array.from({ length: 80 }, (_, i) => `Cheat ${i}\tC${i}`);
    const cheats = parseCheatPaste(
      "",
      ["Effect\tCode", ...rows].join("\n"),
      "x",
    );
    expect(cheats).toHaveLength(50);
  });
});
