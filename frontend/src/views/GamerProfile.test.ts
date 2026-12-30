import { flushPromises, shallowMount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LeaderboardRow } from "@/components/Home/Widgets/leaderboard";
import api from "@/services/api";
import wrappedApi, { type Wrapped } from "@/services/api/wrapped";
import storeAuth from "@/stores/auth";
import { userFixture } from "@/utils/user.fixtures";
import GamerProfile from "./GamerProfile.vue";

vi.mock("vue-i18n");
vi.mock("@/composables/usePageTitle", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/plugins/router", () => ({
  ROUTES: { ROM: "rom", USER_PROFILE: "user-profile", WRAPPED: "wrapped" },
}));
vi.mock("@/services/api", () => ({ default: { get: vi.fn() } }));
vi.mock("@/services/api/wrapped", () => ({
  default: { getWrapped: vi.fn() },
}));

const row: LeaderboardRow = {
  user_id: 1,
  username: "player",
  is_me: true,
  avatar_path: "",
  unlocks_month: 4,
  unlocks_total: 22,
  unlocks_hardcore: 11,
  games: 4,
  beaten: 3,
  mastered: 2,
  last_unlock: null,
  recent: [
    {
      title: "Visible unlock",
      badge_url: null,
      date: "",
      hardcore: false,
      game_ra_id: 1,
      rom_id: 1,
      rom_name: "Visible game",
    },
    {
      title: "Hidden unlock",
      badge_url: null,
      date: "",
      hardcore: false,
      game_ra_id: 2,
      rom_id: null,
      rom_name: null,
    },
  ],
};
const activity: Wrapped = {
  year: new Date().getUTCFullYear(),
  month: 0,
  years: [],
  total_ms: 3_600_000,
  sessions: 1,
  avg_session_ms: 3_600_000,
  current_streak: 1,
  games: 1,
  days_played: 1,
  best_streak: 1,
  longest_session: null,
  top_games: [],
  top_platforms: [],
  weekday_ms: [],
  month_ms: [],
  hour_ms: [],
  daily_ms: [],
};

function mountProfile(scopes = ["roms.read", "roms.user.read"], linked = true) {
  const pinia = createPinia();
  const auth = storeAuth(pinia);
  auth.setCurrentUser(
    userFixture({
      id: 1,
      username: "player",
      oauth_scopes: scopes,
      ra_username: linked ? "player" : null,
    }),
  );
  const wrapper = shallowMount(GamerProfile, {
    // Render link contents so unlock titles inside links are visible.
    global: {
      plugins: [pinia],
      stubs: { RouterLink: { template: "<a><slot /></a>" } },
    },
  });
  return { auth, wrapper };
}

beforeEach(() => {
  vi.mocked(api.get).mockReset();
  vi.mocked(wrappedApi.getWrapped).mockReset();
});

describe("Gamer profile", () => {
  it("shows only the caller's row and only unlocks linked to visible games", async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: [
        {
          ...row,
          user_id: 2,
          recent: [{ ...row.recent[0], title: "Other player's unlock" }],
        },
        row,
      ],
    });
    vi.mocked(wrappedApi.getWrapped).mockResolvedValue(activity);
    const { wrapper } = mountProfile();
    await flushPromises();
    expect(wrapper.text()).toContain("22");
    expect(wrapper.text()).toContain("Visible unlock");
    expect(wrapper.text()).not.toContain("Hidden unlock");
    expect(wrapper.text()).not.toContain("Other player's unlock");
    expect(wrapper.text()).toContain("wrapped.hours-played");
    expect(wrappedApi.getWrapped).toHaveBeenCalledWith(activity.year, 0);
    wrapper.unmount();
  });

  it("does not fetch data without the corresponding scope", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [row] });
    const { wrapper } = mountProfile(["roms.read"]);
    await flushPromises();
    expect(wrappedApi.getWrapped).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain("wrapped.hours-played");
    wrapper.unmount();
  });

  it("shows the unlinked state without fetching achievements", async () => {
    vi.mocked(wrappedApi.getWrapped).mockResolvedValue(activity);
    const { wrapper } = mountProfile(["roms.read", "roms.user.read"], false);
    await flushPromises();
    expect(api.get).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("home.gamer-profile-ra-unlinked");
    wrapper.unmount();
  });

  it("ignores an outstanding response after an account switch", async () => {
    let resolve!: (value: Wrapped) => void;
    vi.mocked(wrappedApi.getWrapped).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { auth, wrapper } = mountProfile(["roms.user.read"]);
    auth.setCurrentUser(
      userFixture({ id: 2, username: "second", oauth_scopes: [] }),
    );
    resolve(activity);
    await flushPromises();
    expect(wrapper.text()).toContain("second");
    expect(wrapper.text()).not.toContain("wrapped.hours-played");
    expect(api.get).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
