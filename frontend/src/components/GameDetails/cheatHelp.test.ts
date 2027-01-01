import { describe, expect, it } from "vitest";
import {
  buttonsFromTitle,
  explainCheat,
  parseButtons,
  playerCheatList,
} from "./cheatHelp";

const labels = (combos: { label: string }[][]) =>
  combos.map((combo) => combo.map((b) => b.label).join("+")).join(", ");

describe("explainCheat", () => {
  it("explains common cheats in plain words", () => {
    expect(explainCheat({ title: "Infinite HP", code: "010FF2D0" }).what).toBe(
      "Your health stays full all the time.",
    );
    expect(
      explainCheat({
        title: "Attack Multiple Times In A Row",
        code: "01FFECCF",
      }).what,
    ).toBe("Your attacks hit several times in a row.");
    expect(explainCheat({ title: "Max Money", code: "019947D3" }).what).toMatch(
      /money/,
    );
  });

  it("marks the value digits of a Game Boy GameShark modifier", () => {
    const help = explainCheat({
      title: "Buy Item At Store Modifier [Slot 1]",
      code: "01007BCF",
    });
    expect(help.what).toMatch(/shop sells/);
    expect(help.valueDigits).toEqual({
      before: "01",
      value: "00",
      after: "7BCF",
    });
    expect(help.valueHint).toMatch(/highlighted digits/);
  });

  it("finds buttons named in the title", () => {
    const help = explainCheat({
      title: "Walk Through Walls (Hold B)",
      code: "010138CD",
    });
    expect(help.press).toBe("hold");
    expect(labels(help.combos)).toBe("B");
    expect(help.caution).toMatch(/Save first/);
    expect(labels(buttonsFromTitle("Moon Jump [L+R]").combos)).toBe("L+R");
    expect(
      labels(buttonsFromTitle("Level Select (Press Select+Up)").combos),
    ).toBe("Select+↑");
  });

  it("prefers what the player wrote", () => {
    const help = explainCheat({
      title: "Code 7",
      code: "8009C6E4 03E7",
      description: "Full life all the time.",
      buttons: "Up, Down, Left, Right, Square, Triangle",
    });
    expect(help.what).toBe("Full life all the time.");
    expect(help.guessed).toBe(false);
    expect(labels(help.combos)).toBe("↑, ↓, ←, →, □, △");
  });

  it("does not repeat a name that already says what the cheat does", () => {
    const help = explainCheat({
      title: "All Of The World Warriors Can Bounce Off The Wall",
      code: "4A6C-6D69",
    });
    expect(help.what).toBeNull();
    expect(help.guessed).toBe(true);
    expect(help.tip).toBeNull();
    expect(help.combos).toEqual([]);
  });

  it("turns notes in the name into a tip and names a partner code", () => {
    const next = explainCheat({
      title:
        "Advances You To The Next Level (Switch Off The Code Before M. Bison Beats You!)",
      code: "6DCF-D764",
    });
    expect(next.what).toBe("Skips ahead to the next level or stage.");
    expect(next.tip).toBe("Switch Off The Code Before M. Bison Beats You!");
    const boss = explainCheat({
      title: "Add To Original Boss Code To Play M.Bison Vs. M.Bison",
      code: "7E0CD108",
    });
    expect(boss.what).toBe(
      "Works together with the Original Boss code: turn both on.",
    );
    // Regions, versions and button hints are not tips.
    expect(
      explainCheat({ title: "Moon Jump (USA)", code: "X" }).tip,
    ).toBeNull();
    expect(
      explainCheat({ title: "Walk Through Walls (Hold B)", code: "X" }).tip,
    ).toBeNull();
    expect(
      explainCheat({
        title:
          "Allows Players To Be The Same Character (Try This With The Codes For Both",
        code: "7E0BF220",
      }),
    ).toMatchObject({
      what: "Both players can pick the same character.",
      tip: "Try This With The Codes For Both.",
    });
  });
});

describe("parseButtons", () => {
  it("reads PlayStation shapes and arrows", () => {
    expect(labels(parseButtons("L1+R1+△, then ○"))).toBe("L1+R1+△, ○");
    expect(labels(parseButtons("^ v < > ✕"))).toBe("↑+↓+←+→+✕");
  });
});

describe("playerCheatList", () => {
  it("puts favorites first and joins code lines for libretro", () => {
    expect(
      playerCheatList([
        { title: "Max Money", code: "01999CD3\n01999DD3" },
        { title: "Infinite HP", code: "010FF2D0", favorite: true },
        { title: "Reference", code: "https://example.com/codes" },
      ]),
    ).toEqual([
      ["★ Infinite HP", "010FF2D0"],
      ["Max Money", "01999CD3+01999DD3"],
    ]);
  });
});
