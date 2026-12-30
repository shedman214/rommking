import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LibraryDoctorOverview from "./LibraryDoctorOverview.vue";

const { getDuplicateGroups, getFirmware, get, post } = vi.hoisted(() => ({
  getDuplicateGroups: vi.fn(),
  getFirmware: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
}));
vi.mock("vue-i18n");
vi.mock("@/services/api/duplicates", () => ({
  default: { getDuplicateGroups },
}));
vi.mock("@/services/api/firmware", () => ({ default: { getFirmware } }));
vi.mock("@/services/api", () => ({ default: { get, post } }));
vi.mock("@/plugins/router", () => ({
  ROUTES: { LIBRARY_MANAGEMENT: "library-management", ROM: "rom" },
}));

function mountOverview() {
  return mount(LibraryDoctorOverview, {
    props: { loading: false },
    global: {
      stubs: {
        RButton: true,
        RIcon: true,
        RouterLink: RouterLinkStub,
      },
    },
  });
}

describe("LibraryDoctorOverview", () => {
  beforeEach(() => {
    const groups = [[1, 2], [3, 4]];
    getDuplicateGroups.mockReset().mockResolvedValue({ data: groups });
    getFirmware.mockReset().mockResolvedValue({ data: [{ id: 1 }] });
    get.mockReset().mockResolvedValue({
      data: [
        {
          rom_id: 9,
          name: "Example game",
          platform_name: "Example platform",
          failures: 3,
          detail: "Launch failed",
          at: "2026-12-30T12:00:00Z",
        },
      ],
    });
    post.mockReset();
  });

  it("shows exact duplicate groups, missing firmware and recorded failures", async () => {
    const wrapper = mountOverview();
    await flushPromises();
    expect(getFirmware).toHaveBeenCalledWith({ missing: true });
    expect(get).toHaveBeenCalledWith("/compatibility/launch-failures");
    expect(wrapper.get('[data-test="duplicates"] strong').text()).toBe("2");
    expect(wrapper.get('[data-test="missing-firmware"] strong').text()).toBe(
      "1",
    );
    expect(wrapper.get('[data-test="launch-failures"] strong').text()).toBe("1");
    const links = wrapper.findAllComponents(RouterLinkStub);
    expect(links.map((link) => link.props("to"))).toEqual([
      { name: "library-management", query: { tab: "duplicates" } },
      { name: "library-management", query: { tab: "missing-firmware" } },
    ]);
    await wrapper.get('[data-test="launch-failures"]').trigger("click");
    expect(wrapper.text()).toContain("Example game");
    expect(wrapper.text()).toContain("Launch failed");
    const gameLink = wrapper.findAllComponents(RouterLinkStub).at(-1);
    expect(gameLink?.props("to")).toEqual({ name: "rom", params: { rom: 9 } });
    expect(post).not.toHaveBeenCalled();
  });

  it("does not present a failed check as zero or hide successful checks", async () => {
    getDuplicateGroups.mockRejectedValue(new Error("Offline"));
    get.mockRejectedValue(new Error("Forbidden"));
    getFirmware.mockResolvedValue({ data: [] });
    const wrapper = mountOverview();
    await flushPromises();

    expect(wrapper.get('[data-test="duplicates"] strong').text()).toBe(
      "settings.doctor-unavailable",
    );
    expect(wrapper.get('[data-test="missing-firmware"] strong').text()).toBe(
      "0",
    );
    expect(wrapper.get('[data-test="launch-failures"] strong').text()).toBe(
      "settings.doctor-unavailable",
    );
    expect(
      wrapper.get('[data-test="launch-failures"]').attributes("disabled"),
    ).toBeDefined();
  });

  it("refreshes the checks and requests a refresh of the main health data", async () => {
    const wrapper = mountOverview();
    await flushPromises();
    getDuplicateGroups.mockResolvedValue({ data: [] });
    wrapper.getComponent({ name: "RButton" }).vm.$emit("click");
    await flushPromises();

    expect(wrapper.emitted("refresh")).toHaveLength(1);
    expect(getDuplicateGroups).toHaveBeenCalledTimes(2);
    expect(getFirmware).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledTimes(2);
    expect(wrapper.get('[data-test="duplicates"] strong').text()).toBe("0");
    expect(post).not.toHaveBeenCalled();
  });
});
