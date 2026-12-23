import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import HowToPlay from "./HowToPlay.vue";

describe("HowToPlay", () => {
  it("shows the basics for every game", () => {
    const text = mount(HowToPlay, { props: { platformSlug: "gba" } }).text();
    expect(text).toContain("How to play");
    expect(text).toContain("Esc twice");
    expect(text).not.toContain("Point-and-click");
  });

  it("adds the platform's own notes", () => {
    const text = mount(HowToPlay, {
      props: { platformSlug: "scummvm" },
    }).text();
    expect(text).toContain("Point-and-click");
    expect(text).toContain("game's own menu");
  });
});
