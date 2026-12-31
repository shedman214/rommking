import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { romFixture } from "@/utils/rom.fixtures";
import FamilyNightDialog from "./FamilyNightDialog.vue";

const { getFamilyNightGames, getRomFilters } = vi.hoisted(() => ({
  getFamilyNightGames: vi.fn(),
  getRomFilters: vi.fn(),
}));

vi.mock("vue-i18n");
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));
vi.mock("@/services/api/familyNight", () => ({
  FAMILY_PAGE_SIZE: 8,
  getFamilyNightGames,
}));
vi.mock("@/services/api/rom", () => ({
  default: { getRomFilters },
}));
vi.mock("@/stores/platforms", () => ({
  default: () => ({ filledPlatforms: [{ id: 3, display_name: "SNES" }] }),
}));

function mountDialog() {
  return mount(FamilyNightDialog, {
    props: { modelValue: true },
    global: {
      stubs: {
        RDialog: { template: "<div><slot name='content' /></div>" },
        RSelect: true,
        RButton: { template: "<button><slot /></button>" },
        GameCover: true,
        RouterLink: { template: "<a><slot /></a>" },
      },
    },
  });
}

beforeEach(() => {
  getFamilyNightGames.mockReset();
  getRomFilters.mockReset();
  getRomFilters.mockResolvedValue({
    data: { player_counts: ["1-4"], age_ratings: ["E"] },
  });
  getFamilyNightGames.mockResolvedValue({
    items: [romFixture({ id: 1, name: "Family favorite" })],
    total: 1,
  });
});

describe("FamilyNightDialog", () => {
  it("loads split-screen games and changes mode without dropping filters", async () => {
    const wrapper = mountDialog();
    await flushPromises();
    expect(wrapper.text()).toContain("Family favorite");
    expect(getFamilyNightGames).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "Split screen" }),
      0,
      expect.any(AbortSignal),
    );

    const mode = wrapper.findAllComponents({ name: "RSelect" })[0]!;
    await mode.vm.$emit("update:modelValue", "Co-operative");
    await flushPromises();
    expect(getFamilyNightGames).toHaveBeenLastCalledWith(
      expect.objectContaining({ mode: "Co-operative" }),
      0,
      expect.any(AbortSignal),
    );
    wrapper.unmount();
  });

  it("draws a random game from the full matching result set", async () => {
    getFamilyNightGames.mockResolvedValue({
      items: [romFixture({ id: 1, name: "First page" })],
      total: 20,
    });
    const wrapper = mountDialog();
    await flushPromises();
    getFamilyNightGames.mockResolvedValue({
      items: [romFixture({ id: 18, name: "Random game" })],
      total: 20,
    });
    const random = vi.spyOn(Math, "random").mockReturnValue(0.9);
    try {
      const button = wrapper
        .findAllComponents({ name: "RButton" })
        .find((b) => b.text() === "home.widget-random-pick")!;
      await button.trigger("click");
      await flushPromises();
      expect(getFamilyNightGames).toHaveBeenLastCalledWith(
        expect.objectContaining({ mode: "Split screen" }),
        18,
        expect.any(AbortSignal),
        1,
      );
      expect(wrapper.text()).toContain("Random game");
      expect(wrapper.text()).not.toContain("First page");
    } finally {
      random.mockRestore();
      wrapper.unmount();
    }
  });

  it("shows the empty state instead of a previous result", async () => {
    const wrapper = mountDialog();
    await flushPromises();
    getFamilyNightGames.mockResolvedValue({ items: [], total: 0 });
    const mode = wrapper.findAllComponents({ name: "RSelect" })[0]!;
    await mode.vm.$emit("update:modelValue", "Multiplayer");
    await flushPromises();
    expect(wrapper.text()).toContain("home.widget-roulette-empty");
    expect(wrapper.text()).not.toContain("Family favorite");
    wrapper.unmount();
  });
});
