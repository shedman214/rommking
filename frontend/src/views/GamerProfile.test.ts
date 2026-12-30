import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import type { GamerProfileSchema } from "@/__generated__";
import api from "@/services/api";
import GamerProfile from "./GamerProfile.vue";

vi.mock("vue-i18n");
vi.mock("@/composables/usePageTitle", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/plugins/router", () => ({
  ROUTES: { ROM: "rom", WRAPPED: "wrapped" },
}));
vi.mock("@/services/api", () => ({ default: { get: vi.fn() } }));

const game = (id: number, name: string) => ({
  id,
  name,
  platform: "Game Boy Advance",
  cover: `/c/${id}.png`,
});

function profile(overrides: Partial<GamerProfileSchema> = {}): GamerProfileSchema {
  return {
    user_id: 1,
    username: "romking",
    avatar_path: "",
    member_since: "2026-01-02T00:00:00Z",
    play: {
      total_ms: 3 * 3_600_000,
      sessions: 4,
      games: 2,
      first_played: "2026-02-01T00:00:00Z",
      favourite_game: { rom: game(7, "AshGray"), ms: 2 * 3_600_000 },
      favourite_platform: { name: "Game Boy Advance", ms: 3 * 3_600_000 },
      top_genres: [
        { name: "RPG", ms: 3 * 3_600_000 },
        { name: "Puzzle", ms: 3_600_000 },
      ],
      recent: [{ rom: game(7, "AshGray"), last_played: "2026-12-29T00:00:00Z" }],
    },
    library: {
      beaten: 3,
      completed_100: 1,
      playing: 2,
      backlog: 5,
      wishlist: 0,
      owned_physical: 1,
    },
    achievements: {
      unlocks: 57,
      hardcore: 0,
      games: 4,
      beaten: 1,
      mastered: 0,
      rarest: [
        {
          title: "Rare one",
          badge_url: null,
          date: "2026-12-01",
          percent: 1.2,
          rom: game(7, "AshGray"),
        },
      ],
      ra: null,
    },
    ...overrides,
  };
}

async function render(data: GamerProfileSchema) {
  vi.mocked(api.get).mockReset();
  vi.mocked(api.get).mockResolvedValue({ data });
  const wrapper = mount(GamerProfile, {
    global: { plugins: [createPinia()], stubs: { RouterLink: true } },
  });
  await flushPromises();
  return wrapper;
}

describe("Gamer profile", () => {
  it("shows tiles, level and the profile cards", async () => {
    const wrapper = await render(profile());

    expect(api.get).toHaveBeenCalledWith("/profile");
    expect(wrapper.find("h1").text()).toBe("romking");
    // 57 unlocks x 10 XP = 570 XP: level 6, 70% of the way to 7.
    expect(wrapper.vm.level).toEqual({ level: 6, percent: 70 });
    expect(wrapper.vm.tiles.map((t) => t.label)).toEqual([
      "profile.time",
      "profile.games",
      "profile.beaten",
      "profile.completed",
      "profile.achievements",
      "profile.mastered",
    ]);
    expect(wrapper.text()).toContain("AshGray");
    expect(wrapper.text()).toContain("RPG");
    expect(wrapper.text()).toContain("Rare one");
  });

  it("leaves out achievement tiles and the level without RetroAchievements", async () => {
    const wrapper = await render(profile({ achievements: null }));

    expect(wrapper.vm.tiles).toHaveLength(4);
    expect(wrapper.find(".r-gp__level").exists()).toBe(false);
    expect(wrapper.text()).not.toContain("profile.rarest");
  });
});
