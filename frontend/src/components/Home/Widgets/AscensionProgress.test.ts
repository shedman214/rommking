import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import AscensionProgress from "./AscensionProgress.vue";
import type { LeaderboardRow } from "./leaderboard";

vi.mock("vue-i18n");
vi.mock("@/composables/useUISettings", async () => {
  const { ref } = await import("vue");
  return {
    useUISettings: () => ({
      ascensionWeeklyGoal: ref("5"),
      ascensionMonthlyGoal: ref("25"),
    }),
  };
});

const row: LeaderboardRow = {
  user_id: 1,
  username: "player",
  avatar_path: "",
  is_me: true,
  unlocks_week: 5,
  unlocks_month: 10,
  unlocks_total: 12,
  unlocks_hardcore: 0,
  games: 2,
  beaten: 0,
  mastered: 1,
  last_unlock: null,
  recent: [],
};

describe("AscensionProgress", () => {
  it("shows personal XP, challenges, and earned badges", () => {
    const w = mount(AscensionProgress, { props: { row } });
    const bars = w.findAll('[role="progressbar"]');
    expect(bars.map((bar) => bar.attributes("aria-valuenow"))).toEqual([
      "20",
      "100",
      "40",
    ]);
    expect(w.text()).toContain("home.ascension-first-achievement");
    expect(w.text()).toContain("home.ascension-first-mastery");
    expect(w.text()).toContain("home.ascension-weekly-complete");
    expect(w.text()).not.toContain("home.ascension-monthly-complete");
  });

  it("updates challenge completion when targets change", async () => {
    const w = mount(AscensionProgress, { props: { row } });
    const [weekly, monthly] = w.findAllComponents({ name: "RSelect" });
    weekly!.vm.$emit("update:modelValue", "10");
    monthly!.vm.$emit("update:modelValue", "10");
    await flushPromises();
    expect(
      w
        .findAll('[role="progressbar"]')
        .map((bar) => bar.attributes("aria-valuenow")),
    ).toEqual(["20", "50", "100"]);
    expect(w.text()).not.toContain("home.ascension-weekly-complete");
    expect(w.text()).toContain("home.ascension-monthly-complete");
  });

  it("hides the weekly goal when the server does not provide weekly totals", () => {
    const olderRow = { ...row };
    delete olderRow.unlocks_week;
    const w = mount(AscensionProgress, { props: { row: olderRow } });
    expect(w.findAll('[role="progressbar"]')).toHaveLength(2);
    expect(w.text()).not.toContain("home.ascension-weekly-complete");
  });

  it("does not render another player's progression", () => {
    const w = mount(AscensionProgress, {
      props: { row: { ...row, is_me: false } },
    });
    expect(w.find(".r-ascension").exists()).toBe(false);
  });
});
