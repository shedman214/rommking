import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LeaderboardWidget from "./LeaderboardWidget.vue";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/services/api", () => ({ default: { get } }));
vi.mock("vue-i18n");

const row = (id: number, month: number, total: number, is_me = false) => ({
  user_id: id,
  username: `user${id}`,
  avatar_path: "",
  is_me,
  unlocks_month: month,
  unlocks_total: total,
  unlocks_hardcore: 0,
  games: 1,
  beaten: 0,
  mastered: 0,
  last_unlock: null,
  recent: [],
});

const names = (w: ReturnType<typeof mount>) =>
  w.findAll(".r-widget-lb__name").map((n) => n.text());

describe("LeaderboardWidget", () => {
  beforeEach(() => get.mockReset());

  it("shows the top three this month, and the viewer when they rank lower", async () => {
    get.mockResolvedValue({
      data: [row(1, 9, 9), row(2, 5, 50), row(3, 4, 4), row(4, 1, 1, true)],
    });
    const w = mount(LeaderboardWidget);
    await flushPromises();

    expect(get).toHaveBeenCalledWith("/achievements/leaderboard");
    expect(names(w)).toEqual(["user1", "user2", "user4"]);
    expect(w.findAll(".r-widget-lb__rank").map((r) => r.text())).toEqual([
      "1",
      "2",
      "4",
    ]);
    expect(w.find(".r-widget-lb__row--me").text()).toContain("user4");
  });

  it("switches to all time", async () => {
    get.mockResolvedValue({ data: [row(1, 9, 9), row(2, 5, 50)] });
    const w = mount(LeaderboardWidget);
    await flushPromises();
    await w.find(".r-widget__action button").trigger("click");

    expect(names(w)).toEqual(["user2", "user1"]);
  });

  it("opens the full leaderboard with each player's details", async () => {
    get.mockResolvedValue({
      data: [
        {
          ...row(1, 9, 9),
          recent: [
            {
              title: "Got it",
              badge_url: null,
              date: "2026-12-20 10:00:00",
              hardcore: true,
              game_ra_id: 7,
              rom_id: 42,
              rom_name: "Doom",
            },
          ],
        },
      ],
    });
    const w = mount(LeaderboardWidget, {
      attachTo: document.body,
      global: { stubs: { RouterLink: { template: "<a><slot /></a>" } } },
    });
    await flushPromises();
    await w.find(".r-widget-lb__open").trigger("click");
    await flushPromises();

    const dialog = document.body.querySelector(".r-lb");
    expect(dialog?.textContent).toContain("Got it");
    expect(dialog?.textContent).toContain("Doom");
    w.unmount();
  });

  it("hides itself when nobody has linked an account", async () => {
    get.mockResolvedValue({ data: [] });
    const w = mount(LeaderboardWidget);
    await flushPromises();

    expect(w.find(".r-widget").exists()).toBe(false);
  });
});
