import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ROUTES } from "@/plugins/routeNames";
import Launch from "./Launch.vue";

const { replace, getRom, playPath, fetchConfig, params } = vi.hoisted(() => ({
  replace: vi.fn(),
  getRom: vi.fn(),
  playPath: vi.fn(),
  fetchConfig: vi.fn(),
  params: { rom: "7" } as Record<string, string>,
}));

vi.mock("vue-i18n");
vi.mock("vue-router", () => ({
  useRoute: () => ({ params }),
  useRouter: () => ({ replace }),
}));
vi.mock("@/services/api/rom", () => ({ default: { getRom } }));
vi.mock("@/islands/streaming/store", () => ({
  useStreamingStore: () => ({ fetchConfig }),
}));
vi.mock("@/composables/useGameActions", () => ({
  useGameActions: () => ({ playPath }),
}));

function mountLaunch() {
  return mount(Launch, {
    global: { stubs: { RButton: true, RIcon: true } },
  });
}

describe("Launch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    params.rom = "7";
    fetchConfig.mockResolvedValue(undefined);
    getRom.mockResolvedValue({ data: { id: 7, name: "Zelda" } });
  });

  it("replaces itself with the player the Play button would open", async () => {
    playPath.mockReturnValue("/rom/7/ejs");
    mountLaunch();
    await flushPromises();
    expect(getRom).toHaveBeenCalledWith({ romId: 7 });
    expect(fetchConfig).toHaveBeenCalled();
    expect(playPath).toHaveBeenCalledWith("auto");
    expect(replace).toHaveBeenCalledWith("/rom/7/ejs");
  });

  it("opens the game page when nothing here can play it", async () => {
    playPath.mockReturnValue(null);
    mountLaunch();
    await flushPromises();
    expect(replace).toHaveBeenCalledWith({
      name: ROUTES.ROM,
      params: { rom: 7 },
    });
  });

  it("still launches when the streaming config cannot load", async () => {
    fetchConfig.mockRejectedValue(new Error("offline"));
    playPath.mockReturnValue("/rom/7/ejs");
    mountLaunch();
    await flushPromises();
    expect(replace).toHaveBeenCalledWith("/rom/7/ejs");
  });

  it("says so when the game is missing", async () => {
    getRom.mockRejectedValue(new Error("404"));
    const wrapper = mountLaunch();
    await flushPromises();
    expect(replace).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("rom.launch-not-found");
  });

  it("rejects an id that is not a number", async () => {
    params.rom = "abc";
    const wrapper = mountLaunch();
    await flushPromises();
    expect(getRom).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("rom.launch-not-found");
  });
});
