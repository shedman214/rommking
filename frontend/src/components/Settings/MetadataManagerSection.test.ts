import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import storeAuth from "@/stores/auth";
import storePermissions from "@/stores/permissions";
import { romFixture } from "@/utils/rom.fixtures";
import { userFixture } from "@/utils/user.fixtures";
import MetadataManagerSection from "./MetadataManagerSection.vue";

const { get, getRoms } = vi.hoisted(() => ({
  get: vi.fn(),
  getRoms: vi.fn(),
}));

vi.mock("vue-i18n");
vi.mock("@/services/api/libraryHealth", () => ({ default: { get } }));
vi.mock("@/services/api/rom", () => ({ default: { getRoms } }));
vi.mock("@/composables/useCan", () => ({
  useCan: () => ({ value: true }),
}));
vi.mock("@/plugins/router", () => ({
  ROUTES: { ROM: "rom" },
}));

const games = [
  { id: 1, name: "Game 1", platform: "GBA", fs_name: "one.gba", cover: null },
  { id: 2, name: "Game 2", platform: "GBA", fs_name: "two.gba", cover: null },
];

function mountManager() {
  return mount(MetadataManagerSection, {
    global: {
      stubs: {
        BulkEditDialog: true,
        SettingsSection: { template: "<section><slot /></section>" },
        RButton: {
          emits: ["click"],
          template: "<button @click=\"$emit('click')\"><slot /></button>",
        },
        RCheckbox: {
          props: ["label"],
          template: "<span>{{ label }}</span>",
        },
        RIcon: true,
        RSpinner: true,
        RouterLink: RouterLinkStub,
      },
    },
  });
}

describe("Metadata Manager", () => {
  beforeEach(() => {
    storeAuth().setCurrentUser(userFixture());
    storePermissions().isAdmin = true;
    const empty = { count: 0, items: [] };
    get.mockReset().mockResolvedValue({
      total: 2,
      no_cover: empty,
      no_summary: empty,
      no_genres: { count: 2, items: games },
      no_age_ratings: empty,
      no_game_modes: empty,
      no_developers: empty,
      no_publishers: empty,
      no_franchises: empty,
    });
    getRoms.mockReset();
  });

  it("opens the existing bulk editor after refetching selected games", async () => {
    getRoms.mockResolvedValue({
      data: { items: [romFixture({ id: 2 }), romFixture({ id: 1 })] },
    });
    const wrapper = mountManager();
    await flushPromises();
    expect(wrapper.text()).toContain("Game 1");
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "gallery.selection-select-all")!
      .trigger("click");
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "gallery.bulk-edit")!
      .trigger("click");
    await flushPromises();
    expect(getRoms).toHaveBeenCalledWith(
      expect.objectContaining({ romIds: [1, 2] }),
    );
    const dialog = wrapper.getComponent({ name: "BulkEditDialog" });
    expect(dialog.props("roms")).toMatchObject([{ id: 1 }, { id: 2 }]);
    wrapper.unmount();
  });

  it("does not edit a partial response after a game becomes hidden", async () => {
    getRoms.mockResolvedValue({ data: { items: [romFixture({ id: 1 })] } });
    const wrapper = mountManager();
    await flushPromises();
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "gallery.selection-select-all")!
      .trigger("click");
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "gallery.bulk-edit")!
      .trigger("click");
    await flushPromises();
    expect(wrapper.findComponent({ name: "BulkEditDialog" }).exists()).toBe(
      false,
    );
    expect(wrapper.text()).toContain(
      "settings.metadata-manager-prepare-failed",
    );
    wrapper.unmount();
  });

  it("distinguishes an unavailable report from a healthy library", async () => {
    get.mockRejectedValue(new Error("offline"));
    const wrapper = mountManager();
    await flushPromises();
    expect(wrapper.text()).toContain("settings.doctor-unavailable");
    expect(wrapper.text()).not.toContain("common.no-results");
    wrapper.unmount();
  });
});
