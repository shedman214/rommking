import { flushPromises, shallowMount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import api from "@/services/api";
import storeScanning from "@/stores/scanning";
import MissingGames from "./MissingGames.vue";

vi.mock("vue-i18n");
vi.mock("@/composables/useCan", () => ({ useCan: () => false }));
vi.mock("@/composables/useConfirm", () => ({ useConfirm: () => vi.fn() }));
vi.mock("@/composables/usePageTitle", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ error: vi.fn() }),
}));
vi.mock("@/plugins/router", () => ({
  ROUTES: { MISSING_FROM_LIBRARY: "missing", ROM: "rom" },
}));
vi.mock("@/services/api", () => ({ default: { get: vi.fn() } }));
vi.mock("@/services/api/gameRequests", () => ({
  default: { enabled: () => Promise.resolve(false) },
}));

function mountReport(scanning = false) {
  const pinia = createPinia();
  const scan = storeScanning(pinia);
  scan.setScanning(scanning);
  const wrapper = shallowMount(MissingGames, {
    global: { plugins: [pinia], stubs: { RouterLink: true } },
  });
  return { scan, wrapper };
}

describe("Missing files report", () => {
  it("retains the last count through a scan and refreshes it when the scan ends", async () => {
    const get = vi.mocked(api.get);
    get.mockReset();
    get.mockResolvedValueOnce({ data: { items: [], total: 610 } });
    get.mockResolvedValueOnce({ data: { items: [], total: 0 } });
    const { scan, wrapper } = mountReport();
    await flushPromises();
    expect(wrapper.get(".r-mg__count").text()).toContain("610");

    scan.setScanning(true);
    await flushPromises();
    expect(wrapper.get('[role="status"]').text()).toBe("scan.scan-in-progress");
    expect(wrapper.get(".r-mg__count").text()).toContain("610");
    expect(get).toHaveBeenCalledTimes(1);

    scan.setScanning(false);
    await flushPromises();
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
    expect(get).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it("waits for the scan before showing a count on a fresh visit", async () => {
    const get = vi.mocked(api.get);
    get.mockReset();
    get.mockResolvedValueOnce({ data: { items: [], total: 0 } });
    const { scan, wrapper } = mountReport(true);
    await flushPromises();
    expect(wrapper.find(".r-mg__count").exists()).toBe(false);
    expect(get).not.toHaveBeenCalled();

    scan.setScanning(false);
    await flushPromises();
    expect(wrapper.find(".r-mg__count").exists()).toBe(true);
    expect(get).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
});
