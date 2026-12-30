import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { CompatibilitySchema } from "@/__generated__";
import { detailedRomFixture } from "@/utils/rom.fixtures";
import GameReadinessPreflight from "./GameReadinessPreflight.vue";

const { get, fetchAvailability } = vi.hoisted(() => ({
  get: vi.fn(),
  fetchAvailability: vi.fn(),
}));
vi.mock("vue-i18n");
vi.mock("@/services/api", () => ({ default: { get } }));
vi.mock("@/islands/streaming/api", () => ({
  default: { fetchAvailability },
}));

const browser = ref(true);
const stream = ref(true);
const format = ref<string | null>(null);
vi.mock("@/composables/useCanPlay", () => ({
  useCanPlay: () => ({
    canPlayEJS: browser,
    canPlayJsDos: ref(false),
    canPlayPico8: ref(false),
    canPlayEasyRpg: ref(false),
    canPlayParchment: ref(false),
    canPlayRuffle: ref(false),
    canPlayStream: stream,
    browserFormatIssue: format,
  }),
}));

const clean: CompatibilitySchema = {
  achievements: "supported",
  bios: "ok",
  last_launch: null,
};

function render() {
  return mount(GameReadinessPreflight, {
    props: {
      rom: detailedRomFixture({
        id: 7,
        platform_slug: "psx",
        has_file_on_disk: true,
      }),
    },
    global: {
      stubs: {
        RIcon: true,
        RButton: { template: "<button><slot /></button>" },
        RDialog: {
          props: ["modelValue"],
          template: `<div v-if="modelValue"><slot name="content" /><slot name="footer" /></div>`,
        },
      },
    },
  });
}

describe("GameReadinessPreflight", () => {
  beforeEach(() => {
    browser.value = true;
    stream.value = true;
    format.value = null;
    get.mockReset().mockResolvedValue({ data: clean });
    fetchAvailability.mockReset().mockResolvedValue({
      data: [
        { platform: "snes", total: 5, online: 5, free: 5 },
        { platform: "PSX", total: 2, online: 2, free: 0 },
      ],
    });
  });

  it("warns about known issues before opening", async () => {
    get.mockResolvedValue({
      data: {
        achievements: "linked",
        bios: "missing",
        last_launch: {
          ok: false,
          detail: "Missing firmware",
          at: "2026-12-30T10:00:00Z",
          failures_since_success: 2,
        },
      },
    });
    const wrapper = render();
    await flushPromises();
    expect(wrapper.get('[data-test="readiness-open"]').text()).toBe(
      "rom.preflight-review",
    );
    expect(fetchAvailability).not.toHaveBeenCalled();

    await wrapper.get('[data-test="readiness-open"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-test="bios"]').text()).toContain(
      "rom.compat-needs-bios",
    );
    expect(wrapper.get('[data-test="ra"]').text()).toContain(
      "rom.compat-achievements-unconfirmed",
    );
    expect(wrapper.get('[data-test="history"]').text()).toContain(
      "Missing firmware",
    );
    expect(wrapper.get('[data-test="stream"]').text()).toContain(
      "rom.play-option-stream-busy",
    );
  });

  it("shows unknown rather than ready when checks fail", async () => {
    get.mockRejectedValue(new Error("Offline"));
    fetchAvailability.mockRejectedValue(new Error("Offline"));
    const wrapper = render();
    await flushPromises();
    await wrapper.get('[data-test="readiness-open"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-test="bios"]').text()).toContain(
      "rom.preflight-unavailable",
    );
    expect(wrapper.get('[data-test="stream"]').text()).toContain(
      "settings.quick-stations-unknown",
    );
  });

  it("explains format issues without querying inaccessible stations", async () => {
    browser.value = false;
    stream.value = false;
    format.value = "js-dos";
    const wrapper = render();
    await wrapper.get('[data-test="readiness-open"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-test="browser"]').text()).toContain("js-dos");
    expect(wrapper.get('[data-test="stream"]').text()).toContain(
      "rom.preflight-route-unavailable",
    );
    expect(fetchAvailability).not.toHaveBeenCalled();
  });
});
