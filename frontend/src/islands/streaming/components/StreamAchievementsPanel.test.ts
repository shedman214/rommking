import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RAGameRomAchievement } from "@/__generated__";
import api from "@/services/api";
import { detailedRomFixture } from "@/utils/rom.fixtures";
import StreamAchievementsPanel from "./StreamAchievementsPanel.vue";

vi.mock("@/services/api", () => ({ default: { get: vi.fn() } }));

function achievement(
  raId: number,
  title: string,
  description: string,
  points: number,
): RAGameRomAchievement {
  return {
    ra_id: raId,
    title,
    description,
    points,
    num_awarded: null,
    num_awarded_hardcore: null,
    badge_id: null,
    badge_url: `b${raId}`,
    badge_path: null,
    badge_url_lock: `l${raId}`,
    badge_path_lock: null,
    display_order: raId,
    type: null,
  };
}

const rom = detailedRomFixture({
  id: 7,
  name: "Pokémon AshGray",
  ra_id: 99,
  merged_ra_metadata: {
    achievements: [
      achievement(1, "First", "Start", 5),
      achievement(2, "Second", "Win", 10),
      achievement(3, "Third", "Catch", 25),
    ],
  },
});

const stubs = {
  RIcon: true,
  RButton: {
    emits: ["click"],
    template: `<button class="close" @click="$emit('click')"><slot /></button>`,
  },
};

function mountPanel(pauseState: "paused" | "running" = "paused") {
  return mount(StreamAchievementsPanel, {
    props: { open: true, rom, pauseState },
    global: { stubs },
  });
}

describe("StreamAchievementsPanel", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(api.get).mockResolvedValue({
      data: {
        available: true,
        reason: null,
        num_achievements: 3,
        num_awarded: 2,
        num_awarded_hardcore: 0,
        completion: "66%",
        highest_award_kind: "beaten-softcore",
        earned: [
          { ra_id: 2, date: "2026-12-23 18:00:00", hardcore: false },
          { ra_id: 1, date: "2026-12-20 10:00:00", hardcore: false },
        ],
      },
    });
  });

  it("shows live progress with the newest unlock first", async () => {
    const wrapper = mountPanel();
    await flushPromises();
    expect(api.get).toHaveBeenCalledWith("/roms/7/achievements/live");
    const text = wrapper.text();
    expect(text).toContain("2 / 3");
    expect(text).toContain("15 / 40 points");
    expect(text).toContain("Beaten");
    expect(text).toContain("Game paused");
    const names = wrapper.findAll(".r-sach__name").map((n) => n.text());
    expect(names).toEqual(["Second", "First"]);
  });

  it("lists what is still to get, with the locked badge", async () => {
    const wrapper = mountPanel("running");
    await flushPromises();
    await wrapper.findAll(".r-sach__tabs button")[1]!.trigger("click");
    expect(wrapper.findAll(".r-sach__name").map((n) => n.text())).toEqual([
      "Third",
    ]);
    expect(wrapper.find(".r-sach__badge").attributes("src")).toBe("l3");
    expect(wrapper.text()).toContain("Game still running");
  });

  it("closes on the close button and on Escape", async () => {
    const wrapper = mountPanel();
    await flushPromises();
    await wrapper.find("button.close").trigger("click");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(wrapper.emitted("close")).toHaveLength(2);
  });
});
