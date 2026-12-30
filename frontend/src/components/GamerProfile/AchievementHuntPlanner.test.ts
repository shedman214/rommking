import { flushPromises, shallowMount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import { romFixture } from "@/utils/rom.fixtures";
import { userFixture } from "@/utils/user.fixtures";
import AchievementHuntPlanner from "./AchievementHuntPlanner.vue";

vi.mock("vue-i18n");
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));
vi.mock("@/services/api/rom", () => ({
  default: { getRoms: vi.fn(), getRomsByRaIds: vi.fn() },
}));

const raProgression = {
  results: [
    {
      rom_ra_id: 5,
      max_possible: 10,
      num_awarded: 8,
      num_awarded_hardcore: 7,
      earned_achievements: [],
    },
  ],
};

function mountPlanner() {
  const pinia = createPinia();
  const auth = storeAuth(pinia);
  auth.setCurrentUser(
    userFixture({
      id: 1,
      ra_username: "player",
      oauth_scopes: ["roms.read"],
      ra_progression: raProgression,
    }),
  );
  const wrapper = shallowMount(AchievementHuntPlanner, {
    global: {
      plugins: [pinia],
      stubs: { RouterLink: { template: "<a><slot /></a>" } },
    },
  });
  return { auth, wrapper };
}

const page = {
  items: [
    romFixture({
      id: 50,
      name: "Visible game",
      ra_id: 5,
      merged_ra_metadata: { hash_match: true },
    }),
  ],
  total: null,
  limit: 1,
  offset: 0,
  char_index: {},
  rom_id_index: [],
};

beforeEach(() => {
  vi.mocked(romApi.getRomsByRaIds).mockReset();
  vi.mocked(romApi.getRoms).mockReset();
});

describe("Achievement Hunt Planner panel", () => {
  it("hydrates only ranked RA ids and links the visible result", async () => {
    vi.mocked(romApi.getRomsByRaIds).mockResolvedValue({ data: page });
    const { wrapper } = mountPlanner();
    await flushPromises();
    expect(romApi.getRomsByRaIds).toHaveBeenCalledWith([5]);
    expect(wrapper.text()).toContain("Visible game");
    expect(romApi.getRoms).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("discards a pending response when the caller loses access", async () => {
    type Response = Awaited<ReturnType<typeof romApi.getRomsByRaIds>>;
    let resolve!: (value: Response) => void;
    vi.mocked(romApi.getRomsByRaIds).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { auth, wrapper } = mountPlanner();
    auth.setCurrentUser(
      userFixture({
        id: 2,
        oauth_scopes: [],
        ra_username: null,
        ra_progression: null,
      }),
    );
    resolve({ data: page } as Response);
    await flushPromises();
    expect(wrapper.text()).not.toContain("Visible game");
    expect(romApi.getRomsByRaIds).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
});
