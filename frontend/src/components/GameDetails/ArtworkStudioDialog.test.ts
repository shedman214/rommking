import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RomArtworkSchema } from "@/__generated__";
import romApi from "@/services/api/rom";
import { detailedRomFixture } from "@/utils/rom.fixtures";
import ArtworkStudioDialog from "./ArtworkStudioDialog.vue";

vi.mock("vue-i18n");
vi.mock("@/services/api/rom", () => ({
  default: {
    getCoverHistory: vi.fn(),
    restoreCover: vi.fn(),
    updateRom: vi.fn(),
  },
}));
const applyRomWrite = vi.fn();
vi.mock("@/composables/useRomSync", () => ({
  useRomSync: () => ({ applyRomWrite }),
}));
const success = vi.fn();
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ success, error: vi.fn() }),
}));
const confirm = vi.fn();
vi.mock("@/composables/useConfirm", () => ({ useConfirm: () => confirm }));
vi.mock("@/utils/artQuality", async (original) => ({
  ...(await original<typeof import("@/utils/artQuality")>()),
  measureImage: vi.fn(() => Promise.resolve({ width: 200, height: 280 })),
}));

const RDialog = {
  props: { modelValue: { type: Boolean, default: false } },
  template: `<div v-if="modelValue"><slot name="content" /></div>`,
};
const RButton = {
  props: { disabled: { type: Boolean, default: false } },
  emits: ["click"],
  template: `<button :disabled="disabled" @click="$emit('click')"><slot /></button>`,
};

const art = (slot: string, url: string, fileName: string | null = null) =>
  ({
    slot,
    url,
    is_video: false,
    disc: null,
    file_id: null,
    file_name: fileName,
    label: null,
    is_override: false,
  }) satisfies RomArtworkSchema;
const rom = detailedRomFixture({
  id: 7,
  name: "Star Fox",
  fs_name: "Star Fox.sfc",
  platform_id: 3,
  locked_fields: [],
  resolved_artwork: [
    art("cover", "/covers/big.png"),
    art("fanart", "/fanart.jpg", "fanart.jpg"),
  ],
});

const kept = {
  name: "20261230T101500000000.png",
  url: "/assets/romm/resources/roms/3/7/cover-history/20261230T101500000000.png",
  saved_at: "2026-12-30T10:15:00Z",
};

function mountStudio() {
  return mount(ArtworkStudioDialog, {
    props: { modelValue: true, rom },
    global: {
      stubs: {
        RDialog,
        RButton,
        GameCard: true,
        RIcon: true,
        RTextField: true,
      },
      provide: { emitter: { emit: vi.fn(), on: vi.fn(), off: vi.fn() } },
    },
  });
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:cover");
  URL.revokeObjectURL = vi.fn();
  vi.mocked(romApi.getCoverHistory).mockResolvedValue({
    data: [kept],
  } as never);
});

describe("ArtworkStudioDialog", () => {
  it("lists the game's art with a quality check for each", async () => {
    const wrapper = mountStudio();
    await flushPromises();
    const slots = wrapper.findAll(".r-studio__slot");
    expect(slots).toHaveLength(2);
    expect(slots[0]?.text()).toContain("rom.studio-slot-cover");
    expect(slots[0]?.text()).toContain("rom.studio-source-provider");
    expect(slots[0]?.find(".r-studio__quality--low").exists()).toBe(true);
    expect(slots[1]?.text()).toContain("rom.studio-slot-background");
  });

  it("shows the kept covers and restores one after confirming", async () => {
    vi.mocked(romApi.restoreCover).mockResolvedValue({ data: rom } as never);
    confirm.mockResolvedValue(true);
    const wrapper = mountStudio();
    await flushPromises();
    const entry = wrapper.get(".r-studio__kept");
    expect(entry.get("img").attributes("src")).toBe(kept.url);

    await entry.get("button").trigger("click");
    await flushPromises();
    expect(romApi.restoreCover).toHaveBeenCalledWith({
      romId: 7,
      name: kept.name,
    });
    expect(applyRomWrite).toHaveBeenCalledWith(rom);
    expect(success).toHaveBeenCalled();
  });

  it("does nothing when the restore is not confirmed", async () => {
    confirm.mockResolvedValue(false);
    const wrapper = mountStudio();
    await flushPromises();
    await wrapper.get(".r-studio__kept button").trigger("click");
    await flushPromises();
    expect(romApi.restoreCover).not.toHaveBeenCalled();
  });

  it("says covers will be kept when none are yet", async () => {
    vi.mocked(romApi.getCoverHistory).mockResolvedValue({ data: [] } as never);
    const wrapper = mountStudio();
    await flushPromises();
    expect(wrapper.text()).toContain("rom.studio-history-empty");
    expect(wrapper.find(".r-studio__kept").exists()).toBe(false);
  });

  it("previews an uploaded cover and applies it with the cover locked", async () => {
    vi.mocked(romApi.updateRom).mockResolvedValue({ data: rom } as never);
    const wrapper = mountStudio();
    await flushPromises();
    const input = wrapper.get('input[type="file"]');
    const file = new File(["x"], "cover.png", { type: "image/png" });
    Object.defineProperty(input.element, "files", { value: [file] });
    await input.trigger("change");
    await flushPromises();
    expect(wrapper.find(".r-studio__preview").exists()).toBe(true);

    const apply = wrapper
      .findAll(".r-studio__preview-actions button")
      .find((b) => b.text().includes("rom.studio-apply"));
    await apply?.trigger("click");
    await flushPromises();
    const call = vi.mocked(romApi.updateRom).mock.calls[0]?.[0];
    expect(call?.lock).toEqual(["url_cover"]);
    expect(call?.rom.artwork).toBe(file);
    expect(wrapper.find(".r-studio__preview").exists()).toBe(false);
  });
});
