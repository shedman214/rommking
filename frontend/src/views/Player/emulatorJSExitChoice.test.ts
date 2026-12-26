import { afterEach, describe, expect, it } from "vitest";
import { askExitChoice } from "./emulatorJSRuntime";

const labels = {
  title: "Exit game?",
  text: "The game is still running.",
  stay: "Keep playing",
  quit: "Exit without saving",
  save: "Save and exit",
};

function mountPlayer(): HTMLElement {
  document.body.innerHTML =
    '<div id="game"><div class="ejs_parent"></div></div>';
  return document.querySelector<HTMLElement>(".ejs_parent")!;
}

function press(label: string) {
  const button = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === label,
  );
  button?.click();
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("askExitChoice", () => {
  it("asks inside the player, so fullscreen still shows it", () => {
    const parent = mountPlayer();
    void askExitChoice(labels);

    expect(parent.querySelector(".rk-ejs-exit[role=dialog]")).not.toBeNull();
    expect(parent.textContent).toContain("Save and exit");
  });

  it.each([
    ["Save and exit", "save"],
    ["Exit without saving", "quit"],
    ["Keep playing", "stay"],
  ])("%s answers %s and closes", async (label, choice) => {
    const parent = mountPlayer();
    const answer = askExitChoice(labels);
    press(label);

    expect(await answer).toBe(choice);
    expect(parent.querySelector(".rk-ejs-exit")).toBeNull();
  });

  it("keeps playing on Escape", async () => {
    mountPlayer();
    const answer = askExitChoice(labels);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    expect(await answer).toBe("stay");
  });

  it("quits straight away when there is no player on the page", async () => {
    expect(await askExitChoice(labels)).toBe("quit");
  });
});
