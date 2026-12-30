import { flushPromises, shallowMount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import type { MemorySchema } from "@/__generated__";
import screenshotApi from "@/services/api/screenshot";
import Memories from "./Memories.vue";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
const route = reactive<{ query: Record<string, string> }>({ query: {} });

vi.mock("vue-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("vue-router")>()),
  useRoute: () => route,
  useRouter: () => ({ replace }),
}));
vi.mock("vue-i18n");
vi.mock("@/composables/usePageTitle", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ error: vi.fn(), success: vi.fn() }),
}));
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));
vi.mock("@/services/api/screenshot", () => ({
  default: {
    getMemories: vi.fn(),
    setScreenshotFavorite: vi.fn(),
    setScreenshotVisibility: vi.fn(),
  },
}));

function memory(id: number, extra: Partial<MemorySchema> = {}): MemorySchema {
  return {
    id,
    rom_id: 7,
    user_id: 1,
    file_name: `shot${id}.png`,
    file_name_no_tags: `shot${id}`,
    file_name_no_ext: `shot${id}`,
    file_extension: "png",
    file_path: "psx/screenshots",
    file_size_bytes: 10,
    full_path: `psx/screenshots/shot${id}.png`,
    download_path: `/api/screenshots/${id}/content`,
    missing_from_fs: false,
    created_at: "2026-12-30T10:00:00Z",
    updated_at: "2026-12-30T10:00:00Z",
    username: "player",
    rom_name: "Metal Gear Solid",
    platform_id: 3,
    platform_name: "PlayStation",
    platform_slug: "psx",
    ...extra,
  };
}

function render() {
  return shallowMount(Memories, {
    global: {
      plugins: [createPinia()],
      stubs: { RouterLink: { template: "<a><slot /></a>" } },
    },
  });
}

const getMemories = vi.mocked(screenshotApi.getMemories);

describe("Memories view", () => {
  beforeEach(() => {
    route.query = {};
    replace.mockReset();
    getMemories.mockReset();
    localStorage.clear();
  });

  it("lists your own memories with the game, platform and badges", async () => {
    getMemories.mockResolvedValue({
      items: [
        memory(1, {
          is_favorite: true,
          memory_kind: "achievement",
          memory_note: "Mind reader",
        }),
        memory(2, { memory_kind: "moment" }),
      ],
      total: 2,
    });
    const wrapper = render();
    await flushPromises();

    expect(getMemories).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "mine", offset: 0, favorites: false }),
    );
    const cards = wrapper.findAll(".r-mem__grid li");
    expect(cards).toHaveLength(2);
    expect(cards[0]!.text()).toContain("Metal Gear Solid");
    expect(cards[0]!.text()).toContain("PlayStation");
    expect(cards[0]!.text()).toContain("memories.badge-achievement-named");
    expect(cards[0]!.find(".r-mem__marks").text()).toContain("⭐");
    expect(cards[1]!.text()).toContain("memories.badge-moment");
    expect(wrapper.find(".r-mem__auto").exists()).toBe(true);
  });

  it("opens the community view from the link and hides your own settings", async () => {
    route.query = { scope: "community" };
    getMemories.mockResolvedValue({ items: [memory(3)], total: 1 });
    const wrapper = render();
    await flushPromises();

    expect(getMemories).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "community" }),
    );
    expect(wrapper.find(".r-mem__auto").exists()).toBe(false);
    expect(wrapper.find(".r-mem__grid li").text()).toContain("player");
  });

  it("filters to one game from the link and loads more pages", async () => {
    route.query = { rom: "7" };
    getMemories
      .mockResolvedValueOnce({ items: [memory(1)], total: 2 })
      .mockResolvedValueOnce({ items: [memory(2)], total: 2 });
    const wrapper = render();
    await flushPromises();

    expect(getMemories).toHaveBeenLastCalledWith(
      expect.objectContaining({ romId: 7, offset: 0 }),
    );
    expect(wrapper.find(".r-mem__game-chip").exists()).toBe(true);

    const more = wrapper
      .findAllComponents({ name: "RButton" })
      .find((b) => b.element.closest(".r-mem__more"));
    more!.vm.$emit("click");
    await flushPromises();
    expect(getMemories).toHaveBeenLastCalledWith(
      expect.objectContaining({ romId: 7, offset: 1 }),
    );
    expect(wrapper.findAll(".r-mem__grid li")).toHaveLength(2);
    expect(wrapper.find(".r-mem__more").exists()).toBe(false);
  });

  it("shows the empty state with a hint when you have none", async () => {
    getMemories.mockResolvedValue({ items: [], total: 0 });
    const wrapper = render();
    await flushPromises();

    const empty = wrapper.findComponent({ name: "REmptyState" });
    expect(empty.exists()).toBe(true);
    expect(empty.props("title")).toBe("memories.empty-mine");
    expect(empty.props("hint")).toBe("memories.empty-mine-hint");
  });
});
