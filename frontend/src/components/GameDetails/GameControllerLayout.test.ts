import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GameControllerLayout from "./GameControllerLayout.vue";

const { remaps, container } = await vi.hoisted(async () => {
  const { ref } = await import("vue");
  return {
    remaps: ref("{}"),
    container: ref<{ emulator: string } | null>({ emulator: "retroarch" }),
  };
});

vi.mock("vue-i18n");
vi.mock("@/composables/useUISettings", () => ({
  useUISettings: () => ({ controllerRemaps: remaps }),
}));
vi.mock("@/islands/streaming/store", () => ({
  useStreamingStore: () => ({ containerForPlatform: () => container.value }),
}));

function mountIt() {
  return mount(GameControllerLayout, {
    props: { romId: 5, platformSlug: "snes", platformName: "SNES" },
    global: { stubs: { RIcon: true } },
  });
}

describe("GameControllerLayout", () => {
  beforeEach(() => {
    remaps.value = "{}";
    container.value = { emulator: "retroarch" };
  });

  it("is hidden when the platform does not stream through RetroArch", () => {
    container.value = { emulator: "pcsx2" };
    expect(mountIt().find(".r-game-layout").exists()).toBe(false);
    container.value = null;
    expect(mountIt().find(".r-game-layout").exists()).toBe(false);
  });

  it("says the standard buttons are used when nothing is saved", () => {
    const w = mountIt();
    expect(w.text()).toContain("play.controller-layout-standard");
    expect(w.find(".r-cl-edit").exists()).toBe(false);
  });

  it("shows the platform layout in use, with what it changes", () => {
    remaps.value = JSON.stringify({ snes: { a: "b", b: "a" } });
    const w = mountIt();
    expect(w.text()).toContain("play.controller-layout-platform");
    expect(w.find(".r-game-layout__summary").text()).toBe("A → B, B → A");
  });

  it("opens the editor seeded from the platform layout and saves per game", async () => {
    remaps.value = JSON.stringify({ snes: { a: "b", b: "a" } });
    const w = mountIt();
    await w.find(".r-game-layout__row button").trigger("click");
    expect(JSON.parse(remaps.value)["rom:5"]).toEqual({ a: "b", b: "a" });
    const select = w.findAll(".r-cl-edit__row select")[4]!; // L
    await select.setValue("r");
    expect(JSON.parse(remaps.value)["rom:5"]).toEqual({
      a: "b",
      b: "a",
      l: "r",
    });
    expect(JSON.parse(remaps.value).snes).toEqual({ a: "b", b: "a" });
    expect(w.text()).toContain("play.controller-layout-game");
  });
});
