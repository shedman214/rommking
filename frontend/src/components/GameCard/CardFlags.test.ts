import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import CardFlags from "./CardFlags.vue";

vi.mock("vue-i18n");
const settings = vi.hoisted(() => ({ regions: false, languages: false }));
vi.mock("@/composables/useUISettings", () => ({
  useUISettings: () => ({
    showRegions: ref(settings.regions),
    showLanguages: ref(settings.languages),
  }),
}));

const mountFlags = (rom: Record<string, unknown>) =>
  mount(CardFlags, {
    props: { rom: { regions: [], languages: [], ...rom } as never },
    global: { stubs: { RIcon: true } },
  });

// rommking: the ROM hack chip.
describe("CardFlags: ROM hack chip", () => {
  it("marks a hack even with region and language flags turned off", () => {
    const wrapper = mountFlags({ release_types: ["hack"] });
    expect(wrapper.find(".card-flags__chip--hack").text()).toBe(
      "rom.hack-badge",
    );
  });

  it("shows nothing for a retail game with flags off", () => {
    const wrapper = mountFlags({ release_types: ["prototype"] });
    expect(wrapper.find(".card-flags").exists()).toBe(false);
  });
});
