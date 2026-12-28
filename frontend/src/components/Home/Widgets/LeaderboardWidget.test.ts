import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LeaderboardWidget from "./LeaderboardWidget.vue";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/services/api", () => ({ default: { get } }));
vi.mock("vue-i18n");

const row = (
  id: number,
  month: number,
  total: number,
  is_me = false,
  week = 0,
) => ({
  user_id: id,
  username: `user${id}`,
  avatar_path: "",
  is_me,
  unlocks_week: week,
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

  it("is called Top players and switches between week, month and all time", async () => {
    get.mockResolvedValue({
      data: [
        row(1, 9, 9, false, 1),
        row(2, 5, 50, false, 0),
        row(3, 2, 2, false, 4),
      ],
    });
    const w = mount(LeaderboardWidget);
    await flushPromises();
    expect(w.find(".r-widget__title").text()).toBe("home.widget-leaderboard");
    const tabs = w.findAll(".r-widget-lb__period");
    expect(tabs.map((b) => b.text())).toEqual([
      "home.widget-leaderboard-week",
      "home.widget-leaderboard-month",
      "home.widget-leaderboard-all-time",
    ]);
    expect(tabs[1]!.attributes("aria-checked")).toBe("true");
    expect(names(w)).toEqual(["user1", "user2", "user3"]);

    await tabs[0]!.trigger("click");
    expect(names(w)).toEqual(["user3", "user1", "user2"]);
    expect(w.findAll(".r-widget-lb__score").map((s) => s.text())).toEqual([
      "4",
      "1",
      "0",
    ]);

    await tabs[2]!.trigger("click");
    expect(names(w)).toEqual(["user2", "user1", "user3"]);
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

  it("shows the RetroAchievements profile, with the RA picture when it differs", async () => {
    get.mockResolvedValue({
      data: [
        {
          ...row(1, 9, 9),
          ra: {
            user: "purifier",
            profile_url: "https://retroachievements.org/user/purifier",
            user_pic_url:
              "https://media.retroachievements.org/UserPic/purifier.png",
            member_since: "2025-06-23 15:11:00",
            points_softcore: 258,
            points_hardcore: 0,
            true_points: 0,
            rich_presence: "Jungle Rollers",
            rich_presence_date: "2026-12-28 05:34:43",
            status: "Online",
            motto: null,
            recently_played: [
              {
                ra_id: 10434,
                title: "Crash Bandicoot",
                console: "PlayStation",
                icon_url: null,
                last_played: "2026-12-28 05:00:00",
                achievements_total: 46,
                achievements_earned: 2,
                achievements_earned_hardcore: 0,
                points_total: 460,
                points_earned: 5,
                rom_id: 77,
              },
            ],
          },
        },
        row(2, 1, 1),
      ],
    });
    const w = mount(LeaderboardWidget, {
      attachTo: document.body,
      global: { stubs: { RouterLink: { template: "<a><slot /></a>" } } },
    });
    await flushPromises();
    await w.find(".r-widget-lb__open").trigger("click");
    await flushPromises();

    const players = [...document.body.querySelectorAll(".r-lb__player")];
    const [first, second] = players as [Element, Element];
    expect(first.querySelector(".r-lb__avatar--ra")?.getAttribute("src")).toBe(
      "https://media.retroachievements.org/UserPic/purifier.png",
    );
    expect(first.querySelector(".r-lb__ra-user")?.getAttribute("href")).toBe(
      "https://retroachievements.org/user/purifier",
    );
    expect(first.querySelector(".r-lb__online")).not.toBeNull();
    expect(first.querySelector(".r-lb__playing")?.textContent).toContain(
      "Jungle Rollers",
    );
    expect(
      first.querySelector(".r-lb__bar-fill")?.getAttribute("style"),
    ).toContain("width: 4%");
    expect(first.textContent).toContain("Crash Bandicoot");
    expect(second.querySelector(".r-lb__ra")).toBeNull();
    w.unmount();
  });

  it("switches to the RetroAchievements board with ranks and RA's top 10", async () => {
    const ra = (
      user: string,
      hardcore: number,
      softcore: number,
      rank: number | null,
    ) => ({
      user,
      profile_url: `https://retroachievements.org/user/${user}`,
      user_pic_url: null,
      member_since: null,
      points_softcore: softcore,
      points_hardcore: hardcore,
      true_points: 0,
      rich_presence: null,
      rich_presence_date: null,
      status: null,
      motto: null,
      recently_played: [],
      rank,
      total_ranked: rank ? 178076 : null,
    });
    get.mockImplementation((url: string) =>
      Promise.resolve(
        url === "/achievements/leaderboard"
          ? {
              data: [
                { ...row(1, 9, 9), ra: ra("casual", 0, 258, null) },
                { ...row(2, 1, 1), ra: ra("hard", 50, 10, 1234) },
              ],
            }
          : {
              data: [
                {
                  rank: 1,
                  user: "Sarconius",
                  profile_url: "https://retroachievements.org/user/Sarconius",
                  user_pic_url: null,
                  points_hardcore: 622377,
                  true_points: 4944897,
                },
              ],
            },
      ),
    );
    const w = mount(LeaderboardWidget, {
      attachTo: document.body,
      global: { stubs: { RouterLink: { template: "<a><slot /></a>" } } },
    });
    await flushPromises();
    await w.find(".r-widget-lb__open").trigger("click");
    await flushPromises();
    const boards = document.body.querySelectorAll<HTMLButtonElement>(
      ".r-lb__boards .r-lb__tab",
    );
    boards[1]?.click();
    await flushPromises();

    expect(get).toHaveBeenCalledWith(
      "/achievements/leaderboard/retroachievements",
    );
    const lists = [...document.body.querySelectorAll(".r-lb__ra-list")];
    const [players, top] = lists as [Element, Element];
    const names = [...players.querySelectorAll(".r-lb__name")].map((n) =>
      n.textContent?.trim(),
    );
    // Hardcore points rank first.
    expect(names).toEqual(["user2", "user1"]);
    expect(players.textContent).toContain("home.leaderboard-ra-rank");
    expect(players.textContent).toContain("home.leaderboard-ra-unranked");
    expect(top.textContent).toContain("Sarconius");
    w.unmount();
  });

  it("hides itself when nobody has linked an account", async () => {
    get.mockResolvedValue({ data: [] });
    const w = mount(LeaderboardWidget);
    await flushPromises();

    expect(w.find(".r-widget").exists()).toBe(false);
  });
});
