import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import AscensionProgress from "./AscensionProgress.vue";
import type { LeaderboardRow } from "./leaderboard";

vi.mock("vue-i18n");

const row: LeaderboardRow = {
  user_id: 1,
  username: "player",
  avatar_path: "",
  is_me: true,
  unlocks_week: 5,
  unlocks_month: 8,
  unlocks_total: 12,
  unlocks_hardcore: 0,
  games: 2,
  beaten: 0,
  mastered: 1,
  last_unlock: null,
  recent: [],
};

describe("AscensionProgress", () => {
  it("shows personal XP, weekly progress, and earned badges", () => {
    const w = mount(AscensionProgress, { props: { row } });
    const bars = w.findAll('[role="progressbar"]');
    expect(bars.map((bar) => bar.attributes("aria-valuenow"))).toEqual([
      "20",
      "100",
    ]);
    expect(w.text()).toContain("home.ascension-first-achievement");
    expect(w.text()).toContain("home.ascension-first-mastery");
    expect(w.text()).toContain("home.ascension-weekly-complete");
  });

  it("hides the weekly goal when the server does not provide weekly totals", () => {
    const w = mount(AscensionProgress, {
      props: { row: { ...row, unlocks_week: undefined } },
    });
    expect(w.findAll('[role="progressbar"]')).toHaveLength(1);
    expect(w.text()).not.toContain("home.ascension-weekly-complete");
  });

  it("does not render another player's progression", () => {
    const w = mount(AscensionProgress, {
      props: { row: { ...row, is_me: false } },
    });
    expect(w.find(".r-ascension").exists()).toBe(false);
  });
});
