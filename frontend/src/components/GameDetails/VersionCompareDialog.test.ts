import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VersionComparison } from "@/services/api/versionCompare";
import VersionCompareDialog from "./VersionCompareDialog.vue";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("vue-i18n");
vi.mock("@/services/api", () => ({ default: { get } }));

function row(rom_id: number, overrides = {}) {
  return {
    rom_id,
    name: "Metroid",
    file_name: `Metroid ${rom_id}.nes`,
    relation: rom_id === 1 ? "this" : "version",
    platform_id: 1,
    platform_name: "NES",
    platform_slug: "nes",
    regions: ["USA"],
    languages: ["English"],
    revision: null,
    version: null,
    size_bytes: 1024,
    rating: null,
    ra_id: null,
    ra_achievements: null,
    ra_hash_match: false,
    verified: false,
    play: "browser",
    is_main: false,
    last_played: null,
    ...overrides,
  };
}

const comparison: VersionComparison = {
  rom_id: 1,
  versions: [
    row(1, { regions: ["Japan"] }),
    row(2, { verified: true }),
  ] as VersionComparison["versions"],
  suggested_id: 2,
  reasons: ["playable", "verified", "english"],
};

function render(modelValue = true) {
  return mount(VersionCompareDialog, {
    props: { modelValue, romId: 1 },
    global: {
      stubs: {
        RIcon: true,
        RTag: { props: ["text"], template: "<span class='tag'>{{ text }}</span>" },
        RSwitch: {
          props: ["modelValue", "label"],
          emits: ["update:modelValue"],
          template: `<button class="switch" @click="$emit('update:modelValue', !modelValue)">{{ label }}</button>`,
        },
        RButton: {
          props: ["to"],
          template: "<button class='btn' :data-to='to ? JSON.stringify(to) : null'><slot /></button>",
        },
        RDialog: {
          props: ["modelValue"],
          template: `<div v-if="modelValue"><slot name="header" /><slot name="content" /><slot name="footer" /></div>`,
        },
      },
    },
  });
}

describe("VersionCompareDialog", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ data: comparison });
  });

  it("loads the versions only once it opens", async () => {
    const wrapper = render(false);
    await flushPromises();
    expect(get).not.toHaveBeenCalled();
    await wrapper.setProps({ modelValue: true });
    await flushPromises();
    expect(get).toHaveBeenCalledWith("/roms/1/versions");
  });

  it("shows one card per version with the suggestion and its reasons", async () => {
    const wrapper = render();
    await flushPromises();

    const cards = wrapper.findAll(".r-vc__card");
    expect(cards).toHaveLength(2);
    const [first, second] = cards;
    expect(first?.text()).toContain("Metroid 1.nes");
    expect(second?.classes()).toContain("r-vc__card--pick");
    expect(second?.text()).toContain("rom.versions-suggested");
    const suggestion = wrapper.find(".r-vc__suggest").text();
    expect(suggestion).toContain("rom.versions-reason-playable");
    expect(suggestion).toContain("rom.versions-reason-verified");
    // Only the other version gets an Open link.
    const links = wrapper
      .findAll(".r-vc__card .btn")
      .map((b) => b.attributes("data-to"));
    expect(links).toEqual([JSON.stringify({ name: "rom", params: { rom: "2" } })]);
  });

  it("can hide the rows that are the same for every version", async () => {
    const wrapper = render();
    await flushPromises();
    const card = () => wrapper.findAll(".r-vc__card").at(0);
    expect(card()?.findAll(".r-vc__row")).toHaveLength(10);

    await wrapper.find(".switch").trigger("click");

    const rows = card()?.findAll("dt") ?? [];
    expect(rows.map((r) => r.text())).toEqual([
      "rom.versions-field-regions",
      "rom.versions-field-verified",
    ]);
  });

  it("says when the versions cannot be loaded", async () => {
    get.mockRejectedValue(new Error("boom"));
    const wrapper = render();
    await flushPromises();
    expect(wrapper.find("[role=alert]").text()).toBe("rom.versions-load-failed");
  });
});
