import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { computed } from "vue";
import type { CompatibilitySchema } from "@/__generated__";
import { detailedRomFixture } from "@/utils/rom.fixtures";
import CompatibilityChips from "./CompatibilityChips.vue";

const { get, stream } = vi.hoisted(() => ({
  get: vi.fn(),
  stream: { value: false },
}));
vi.mock("@/services/api", () => ({ default: { get } }));
vi.mock("vue-i18n");
vi.mock("@/composables/useCanPlay", () => {
  const no = computed(() => false);
  return {
    useCanPlay: () => ({
      canPlayEJS: no,
      canPlayJsDos: no,
      canPlayPico8: no,
      canPlayEasyRpg: no,
      canPlayParchment: no,
      canPlayRuffle: no,
      canReachStream: computed(() => stream.value),
    }),
  };
});

const rom = detailedRomFixture({ id: 7 });
const answer = (data: CompatibilitySchema) => get.mockResolvedValue({ data });

describe("CompatibilityChips", () => {
  beforeEach(() => {
    get.mockReset();
    stream.value = false;
  });

  it("shows a failed launch first, with its reason", async () => {
    answer({
      achievements: "supported",
      bios: "missing",
      last_launch: {
        ok: false,
        detail: "BIOS not found",
        at: "2026-12-29T10:00:00Z",
        failures_since_success: 3,
      },
    });
    stream.value = true;
    const wrapper = mount(CompatibilityChips, { props: { rom } });
    await flushPromises();

    expect(get).toHaveBeenCalledWith("/roms/7/compatibility", {
      signal: expect.any(AbortSignal),
    });
    const texts = wrapper.findAll(".r-compat > *").map((c) => c.text());
    expect(texts).toEqual([
      `rom.compat-launch-failed-n:${JSON.stringify({ n: 3 })}`,
      "rom.compat-needs-bios",
      "rom.compat-achievements",
      "rom.compat-streams",
    ]);
    expect(wrapper.find('[title="BIOS not found"]').exists()).toBe(true);
  });

  it("renders nothing when there is nothing to say", async () => {
    answer({ achievements: "none", bios: "not_needed", last_launch: null });
    const wrapper = mount(CompatibilityChips, { props: { rom } });
    await flushPromises();

    expect(wrapper.find(".r-compat").exists()).toBe(false);
  });
});
