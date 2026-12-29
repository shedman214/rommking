/* eslint-disable vue/one-component-per-file */
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import type { SimpleRom } from "@/stores/roms";
import { romFixture } from "@/utils/rom.fixtures";
import RandomPickWidget from "./RandomPickWidget.vue";

const { getRandomRom, snackbarError, poll } = vi.hoisted(() => ({
  getRandomRom: vi.fn(),
  snackbarError: vi.fn(),
  poll: vi.fn(),
}));

vi.mock("vue-i18n");

vi.mock("@/plugins/router", () => ({
  ROUTES: { ROM: "rom" },
}));

vi.mock("@/services/api/rom", () => ({
  default: { getRandomRom },
}));

vi.mock("@/composables/useVisiblePoll", () => ({ useVisiblePoll: poll }));

vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ error: snackbarError }),
}));

vi.mock("@/lib", () => ({
  RButton: defineComponent({
    props: { disabled: { type: Boolean, default: false } },
    emits: ["click"],
    template:
      '<button class="reroll" :disabled="disabled" @click="$emit(\'click\')" />',
  }),
  RChip: defineComponent({ template: "<span><slot /></span>" }),
}));

vi.mock("@/components/shared/CachedPlatformIcon.vue", () => ({
  default: defineComponent({ template: "<i />" }),
}));

vi.mock("@/components/shared/GameCover.vue", () => ({
  default: defineComponent({ template: "<figure />" }),
}));

vi.mock("./WidgetCard.vue", () => ({
  default: defineComponent({
    template: "<section><slot name='action' /><slot /></section>",
  }),
}));

function rom(overrides: Partial<SimpleRom> = {}): SimpleRom {
  return romFixture({
    id: 42,
    name: "Chrono Trigger",
    fs_name: "chrono-trigger.sfc",
    platform_slug: "snes",
    platform_display_name: "Super Nintendo",
    regions: ["USA"],
    is_identified: true,
    ...overrides,
  });
}

function mountWidget(weekly = false) {
  return mount(RandomPickWidget, {
    props: { weekly },
    global: { stubs: { RouterLink: { template: "<a><slot /></a>" } } },
  });
}

describe("RandomPickWidget", () => {
  it("resolves a pick with a single request", async () => {
    // Issue #4066: the pick used to cost a count request plus a fetch at a
    // random offset, which got slower the bigger the library was.
    getRandomRom.mockResolvedValue({ data: rom() });

    const wrapper = mountWidget();
    await flushPromises();

    expect(getRandomRom).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain("Chrono Trigger");
  });

  it("shows the empty copy when the library holds no roms", async () => {
    getRandomRom.mockResolvedValue({ data: null });

    const wrapper = mountWidget();
    await flushPromises();

    expect(wrapper.text()).toContain("home.widget-random-pick-empty");
    expect(snackbarError).not.toHaveBeenCalled();
  });

  it("shows the error copy without a snackbar on the first pick", async () => {
    getRandomRom.mockRejectedValue(new Error("boom"));

    const wrapper = mountWidget();
    await flushPromises();

    expect(wrapper.text()).toContain("home.widget-random-pick-error");
    expect(snackbarError).not.toHaveBeenCalled();
  });

  it("rerolls on demand and keeps the previous pick when the reroll fails", async () => {
    getRandomRom.mockResolvedValue({ data: rom() });

    const wrapper = mountWidget();
    await flushPromises();

    getRandomRom.mockRejectedValue(new Error("boom"));
    await wrapper.get("button.reroll").trigger("click");
    await flushPromises();

    expect(getRandomRom).toHaveBeenCalledTimes(2);
    // A failed request says nothing about the library, so the card keeps
    // showing the game it already had and reports through the snackbar.
    expect(wrapper.text()).toContain("Chrono Trigger");
    expect(snackbarError).toHaveBeenCalledTimes(1);
  });
});


describe("Game of the Week", () => {
  it("requests a weekly pick and has no reroll action", async () => {
    getRandomRom.mockResolvedValue({ data: rom() });
    const wrapper = mountWidget(true);
    await flushPromises();

    expect(getRandomRom).toHaveBeenCalledExactlyOnceWith({ weekly: true });
    expect(wrapper.text()).toContain("Chrono Trigger");
    expect(wrapper.find("button.reroll").exists()).toBe(false);
    wrapper.unmount();
  });

  it("reports an empty eligible library without offering a reroll", async () => {
    getRandomRom.mockResolvedValue({ data: null });
    const wrapper = mountWidget(true);
    await flushPromises();

    expect(wrapper.text()).toContain("home.widget-game-of-week-empty");
    expect(wrapper.find("button.reroll").exists()).toBe(false);
    wrapper.unmount();
  });

  it("refreshes only when the UTC week changes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-28T00:00:00Z"));
      getRandomRom.mockResolvedValue({ data: rom() });
      const wrapper = mountWidget(true);
      await flushPromises();

      const tick = poll.mock.calls.at(-1)![0] as () => void;
      vi.setSystemTime(new Date("2027-01-03T23:59:00Z"));
      tick();
      await flushPromises();
      expect(getRandomRom).toHaveBeenCalledTimes(1);

      vi.setSystemTime(new Date("2027-01-04T00:00:00Z"));
      getRandomRom.mockResolvedValue({ data: rom({ name: "Next game" }) });
      tick();
      await flushPromises();
      expect(getRandomRom).toHaveBeenCalledTimes(2);
      expect(wrapper.text()).toContain("Next game");
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
