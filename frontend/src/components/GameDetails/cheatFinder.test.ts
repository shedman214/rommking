import { describe, expect, it } from "vitest";
import {
  directImportHost,
  LIBRETRO_LIMITS,
  parseCheatFile,
  parseCheatPaste,
  pastedSource,
  providerSearch,
  readableCode,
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

  it("reads big libretro-database files with their own limits", () => {
    const content = Array.from(
      { length: 300 },
      (_, i) => `cheat${i}_desc = "Code ${i}"\ncheat${i}_code = "C${i}"`,
    ).join("\n");
    expect(() => parseCheatFile("big.cht", content)).toThrow();
    const entries = parseCheatFile("big.cht", content, LIBRETRO_LIMITS);
    expect(entries).toHaveLength(300);
    expect(entries[0]).toEqual({
      title: "Code 0",
      code: "C0",
      format: "libretro",
    });
  });

  it("only offers direct import for sites that allow it", () => {
    expect(directImportHost("https://www.gamehacking.org/game/1")).toBe(
      "gamehacking.org",
    );
    expect(directImportHost("https://www.cheatcc.com/genesis/x.html")).toBe(
      "cheatcc.com",
    );
    // Neoseeker refuses servers (403) and SuperCheats pages are prose:
    // search links and copy/paste only.
    expect(directImportHost("https://www.supercheats.com/x.htm")).toBeNull();
    expect(directImportHost("https://www.neoseeker.com/x/cheats/")).toBeNull();
    expect(directImportHost("https://gamefaqs.gamespot.com/x")).toBeNull();
    expect(directImportHost("not a url")).toBeNull();
  });

  it("reads a GameHacking.org code list", () => {
    const row = (
      id: number,
      title: string,
      by: string,
      device: string,
      code: string,
    ) => `
      <tr><td><div class="row">
        <div class="codID col-sm-5 col-md-6">
          <label for="code${id}"><input id="code${id}" type="checkbox" value="${id}" name="codID[]"/> ${title} </label>
          <small>by <a href="/hackers/${by}">${by}</a></small>
        </div>
        <div class="col-sm-3"><small> ${device} </small></div>
        <div class="col-sm-4 col-md-3"><pre>${code}</pre></div>
      </div></td></tr>`;
    const html = `<a href="https://gamehacking.org/">GameHacking.org</a><table class="table">${row(
      1,
      "Infinite lives",
      "Galoob",
      "Game Genie",
      "003-83F-3BE",
    )}${row(2, "Max rings", "InterAct", "Action Replay", "FFFE20:00FF\nFFFE21:00FF")}</table>`;
    expect(parseCheatPaste(html, "", "GameHacking.org")).toEqual([
      {
        title: "Infinite lives",
        code: "003-83F-3BE",
        format: "GameHacking.org Game Genie",
      },
      {
        title: "Max rings",
        code: "FFFE20:00FF\nFFFE21:00FF",
        format: "GameHacking.org Action Replay",
      },
    ]);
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
    expect(() =>
      parseCheatPaste("", "a".repeat(4 * 1024 * 1024 + 1), "x"),
    ).toThrow("size");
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

  // Recreated from the GameFAQs Sonic the Hedgehog 2 cheats page layout: each
  // cheat is a title with a platform tag, a description and a credit line.
  const SONIC_HTML = `
  <nav><a>Boards</a><a>News</a></nav>
  <h1>Sonic the Hedgehog 2 - Cheats</h1>
  <div class="pod"><h2>Codes</h2>
    <div class="cheat">
      <h3>All 7 Chaos Emeralds <span class="tag">3DS</span></h3>
      <p>Go to Sound Test and play 04, 01, 02, 06.</p>
    </div>
    <div class="contrib">Contributed By: <a>mtpfreak</a> <span>74</span> <span>43</span></div>
    <h3>Change Tails' name to Miles in game above lives <span>GEN</span></h3>
    <p>Press up, up, up, down, down, down, up at the title screen</p>
    <div class="contrib">Contributed By: <a>Ness_</a> 85 49</div>
    <h3>Debug Mode</h3>
    <p>Enter the level select code first.</p>
    <p>Then play 1, 9, 9, 2, 1, 1, 2, 4.</p>
    <div class="contrib">Contributed By: <a>mtpfreak</a></div>
  </div>
  <aside><h2>Games You May Like</h2><p>Sonic the Hedgehog</p></aside>
  <a href="https://gamefaqs.gamespot.com/pc/618790-sonic-the-hedgehog-2/cheats">x</a>`;

  it("reads a whole copied GameFAQs page laid out as credited entries", () => {
    const cheats = parseCheatPaste(SONIC_HTML, "", "GameFAQs");
    expect(cheats).toEqual([
      {
        title: "All 7 Chaos Emeralds",
        code: "Go to Sound Test and play 04, 01, 02, 06.\n\nContributed by mtpfreak",
        format: "GameFAQs 3DS",
      },
      {
        title: "Change Tails' name to Miles in game above lives",
        code: "Press up, up, up, down, down, down, up at the title screen\n\nContributed by Ness_",
        format: "GameFAQs GEN",
      },
      {
        title: "Debug Mode",
        code: "Enter the level select code first.\nThen play 1, 9, 9, 2, 1, 1, 2, 4.\n\nContributed by mtpfreak",
        format: "GameFAQs",
      },
    ]);
  });

  it("reads the same page when only plain text was copied", () => {
    const text = [
      "Boards News Q&A",
      "Sonic the Hedgehog 2 - Cheats",
      "Codes",
      "All 7 Chaos Emeralds 3DS",
      "Go to Sound Test and play 04, 01, 02, 06.",
      "Contributed By: mtpfreak",
      "74",
      "43",
      "All Emeralds",
      "IOS",
      "Access the level select, then play 04, 01, 02, 06.",
      "Contributed By: RibShark ↑ 98 ↓ 53",
      "Unlockables",
      "Debug Mode",
      "Enter the level select code first.",
      "Contributed By: mtpfreak",
      "Games You May Like",
    ].join("\n");
    expect(parseCheatPaste("", text, "Pasted")).toEqual([
      {
        title: "All 7 Chaos Emeralds",
        code: "Go to Sound Test and play 04, 01, 02, 06.\n\nContributed by mtpfreak",
        format: "Pasted 3DS",
      },
      {
        title: "All Emeralds",
        code: "Access the level select, then play 04, 01, 02, 06.\n\nContributed by RibShark",
        format: "Pasted IOS",
      },
      {
        title: "Debug Mode",
        code: "Enter the level select code first.\n\nContributed by mtpfreak",
        format: "Pasted",
      },
    ]);
  });

  it("prefers a Code table when the page has one", () => {
    const html = `<h3>Mystery Gift</h3><table><tr><th>Effect</th><th>Code</th></tr>
      <tr><td>Pawmot</td><td>Y0AS0B1R1B1R1R1</td></tr></table>
      <div>Contributed By: someone</div>`;
    expect(parseCheatPaste(html, "", "GameFAQs")).toEqual([
      { title: "Pawmot", code: "Y0AS0B1R1B1R1R1", format: "GameFAQs" },
    ]);
  });
});

describe("readableCode", () => {
  it("puts libretro address and value pairs on their own lines", () => {
    expect(readableCode("800615D0+0200+800344E0+1D80")).toBe(
      "800615D0 0200\n800344E0 1D80",
    );
    expect(readableCode("D005E400+????")).toBe("D005E400 ????");
  });

  it("splits other joined codes one per line and leaves the rest alone", () => {
    expect(readableCode("FFFE12:0009+FFFE18:0009")).toBe(
      "FFFE12:0009\nFFFE18:0009",
    );
    expect(readableCode("AXST-AA3A")).toBe("AXST-AA3A");
    expect(readableCode("800615D0 0200\n800344E0 1D80")).toBe(
      "800615D0 0200\n800344E0 1D80",
    );
  });
});
