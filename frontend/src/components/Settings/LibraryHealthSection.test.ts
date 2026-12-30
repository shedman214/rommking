import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import storePermissions from "@/stores/permissions";
import LibraryHealthSection from "./LibraryHealthSection.vue";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("vue-i18n");
vi.mock("@/services/api/libraryHealth", () => ({ default: { get } }));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ error: vi.fn() }),
}));
vi.mock("@/plugins/router", () => ({
  ROUTES: { LIBRARY_MANAGEMENT: "library-management", ROM: "rom" },
}));

function mountHealth() {
  return mount(LibraryHealthSection, {
    global: {
      stubs: {
        LibraryDoctorOverview: true,
        RouterLink: RouterLinkStub,
        SettingsSection: { template: "<section><slot /></section>" },
        RButton: true,
        RIcon: true,
        RSpinner: true,
      },
    },
  });
}

describe("Library Doctor access", () => {
  beforeEach(() => {
    storePermissions().reset();
    const bucket = { count: 0, items: [] };
    get.mockReset().mockResolvedValue({
      total: 0,
      unmatched: bucket,
      no_cover: bucket,
      no_summary: bucket,
      no_page_art: bucket,
      ra_hash_unlinked: bucket,
      ra_link_no_hash: bucket,
      ra_hash_unconfirmed: bucket,
      ra_hash_confirmed: 0,
      missing_from_disk: 0,
      bulk: { running: false, done: 0, total: 0, saved: 0 },
    });
  });

  it("only mounts the extra diagnostics for an administrator", async () => {
    const wrapper = mountHealth();
    await flushPromises();
    expect(
      wrapper.findComponent({ name: "LibraryDoctorOverview" }).exists(),
    ).toBe(false);

    storePermissions().isAdmin = true;
    await flushPromises();
    expect(
      wrapper.findComponent({ name: "LibraryDoctorOverview" }).exists(),
    ).toBe(true);

    storePermissions().isAdmin = false;
    await flushPromises();
    expect(
      wrapper.findComponent({ name: "LibraryDoctorOverview" }).exists(),
    ).toBe(false);
  });

  it("can refresh the existing health data from the doctor overview", async () => {
    storePermissions().isAdmin = true;
    const wrapper = mountHealth();
    await flushPromises();
    wrapper.getComponent({ name: "LibraryDoctorOverview" }).vm.$emit("refresh");
    await flushPromises();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("shows an unavailable state if the health request fails", async () => {
    get.mockRejectedValue(new Error("Offline"));
    const wrapper = mountHealth();
    await flushPromises();
    expect(wrapper.text()).toContain("settings.doctor-unavailable");
  });
});
