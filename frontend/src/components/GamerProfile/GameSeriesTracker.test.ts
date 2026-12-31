import { flushPromises, shallowMount } from "@vue/test-utils";
import { AxiosHeaders, type AxiosResponse } from "axios";
import { createPinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RomFiltersDict } from "@/__generated__";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import {
  romFixture,
  romMetadataFixture,
  romUserFixture,
} from "@/utils/rom.fixtures";
import { userFixture } from "@/utils/user.fixtures";
import GameSeriesTracker from "./GameSeriesTracker.vue";

vi.mock("vue-i18n");
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));
vi.mock("@/services/api/rom", () => ({
  default: { getFilterValues: vi.fn(), getRoms: vi.fn() },
}));
vi.mock("@/components/shared/GameCover.vue", () => ({
  default: { template: "<div />" },
}));

function response<T>(data: T): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: "OK",
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() },
  };
}

const filters: RomFiltersDict = {
  franchises: ["Space Rangers"],
  collections: ["Space Rangers"],
  genres: [],
  companies: [],
  publishers: [],
  developers: [],
  game_modes: [],
  age_ratings: [],
  player_counts: [],
  regions: [],
  languages: [],
  tags: [],
  release_types: [],
  platforms: [],
};
const page = {
  items: [
    romFixture({
      id: 1,
      name: "First game",
      metadatum: romMetadataFixture({ first_release_date: Date.UTC(1998, 0) }),
      rom_user: romUserFixture({ status: "finished" }),
    }),
    romFixture({ id: 2, name: "Second game" }),
  ],
  total: 2,
  limit: 50,
  offset: 0,
  char_index: {},
  rom_id_index: [],
};

function mountTracker(scopes = ["roms.read", "roms.user.read"]) {
  const pinia = createPinia();
  const auth = storeAuth(pinia);
  auth.setCurrentUser(userFixture({ id: 1, oauth_scopes: scopes }));
  const wrapper = shallowMount(GameSeriesTracker, {
    global: {
      plugins: [pinia],
      stubs: {
        RSelect: {
          props: ["modelValue", "items"],
          emits: ["update:modelValue"],
          template: `<select @change="$emit('update:modelValue', $event.target.value)">
            <option v-for="item in items" :key="item.value" :value="item.value">{{ item.title }}</option>
          </select>`,
        },
        RouterLink: { template: "<a><slot /></a>" },
        RButton: { template: "<button><slot /></button>" },
      },
    },
  });
  return { wrapper, auth };
}

beforeEach(() => {
  vi.mocked(romApi.getFilterValues).mockReset();
  vi.mocked(romApi.getRoms).mockReset();
  vi.mocked(romApi.getFilterValues).mockResolvedValue(response(filters));
});

describe("Game Series Tracker panel", () => {
  it("loads a selected franchise in release order with grouped versions", async () => {
    vi.mocked(romApi.getRoms).mockResolvedValue(response(page));
    const { wrapper } = mountTracker();
    await flushPromises();
    expect(romApi.getRoms).not.toHaveBeenCalled();
    await wrapper.get("select").setValue("franchise:Space Rangers");
    await flushPromises();
    expect(romApi.getRoms).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedFranchises: ["Space Rangers"],
        orderBy: "first_release_date",
        orderDir: "asc",
        groupByMetaId: true,
        offset: 0,
        limit: 50,
      }),
    );
    expect(wrapper.text()).toContain("First game");
    expect(wrapper.text()).toContain("1998");
    expect(wrapper.get(".r-series__next").text()).toContain("Second game");
    wrapper.unmount();
  });

  it("shows the release year from a millisecond release date", async () => {
    const dated = romFixture({ id: 3, name: "Dated game" });
    dated.metadatum = {
      ...dated.metadatum,
      first_release_date: Date.UTC(1996, 1, 27),
    };
    vi.mocked(romApi.getRoms).mockResolvedValue(
      response({ ...page, items: [dated], total: 1 }),
    );
    const { wrapper } = mountTracker();
    await flushPromises();
    await wrapper.get("select").setValue("franchise:Space Rangers");
    await flushPromises();
    expect(wrapper.text()).toContain("1996");
    wrapper.unmount();
  });

  it("uses the collection filter for series and ignores stale account responses", async () => {
    type Response = Awaited<ReturnType<typeof romApi.getRoms>>;
    let resolve!: (result: Response) => void;
    vi.mocked(romApi.getRoms).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { wrapper, auth } = mountTracker();
    await flushPromises();
    await wrapper.get("select").setValue("collection:Space Rangers");
    expect(romApi.getRoms).toHaveBeenCalledWith(
      expect.objectContaining({ selectedCollections: ["Space Rangers"] }),
    );
    auth.setCurrentUser(userFixture({ id: 2, oauth_scopes: [] }));
    resolve(response(page));
    await flushPromises();
    expect(wrapper.text()).not.toContain("First game");
    expect(wrapper.text()).not.toContain("Second game");
    wrapper.unmount();
  });

  it("does not request series metadata without both read scopes", async () => {
    const { wrapper } = mountTracker(["roms.read"]);
    await flushPromises();
    expect(romApi.getFilterValues).not.toHaveBeenCalled();
    expect(romApi.getRoms).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
