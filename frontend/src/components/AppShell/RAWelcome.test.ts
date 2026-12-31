import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStartupDialogs } from "@/composables/useStartupDialogs";
import storeAuth from "@/stores/auth";
import RAWelcome from "./RAWelcome.vue";

// The guide gate reads per-user UI settings; here the guide is already read.
vi.mock("@/composables/useGuideGate", async () => {
  const { ref } = await import("vue");
  return {
    useGuideGate: () => ({ mustReadGuide: ref(false), acknowledge: () => {} }),
  };
});

vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const stubs = {
  RDialog: {
    props: { modelValue: { type: Boolean, default: false } },
    template:
      '<div v-if="modelValue" class="dlg"><slot name="content" /><slot name="footer" /></div>',
  },
};

describe("RAWelcome", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    useStartupDialogs().raWelcomeOpen.value = false;
    useStartupDialogs().releaseNotesOpen.value = false;
    vi.useFakeTimers();
    // jsdom reports itself as automated; the guide skips automated browsers.
    Object.defineProperty(navigator, "webdriver", {
      value: false,
      configurable: true,
    });
  });

  it("guides a user with no RetroAchievements account", async () => {
    storeAuth().setCurrentUser({ id: 5, ra_username: null } as never);
    const wrapper = mount(RAWelcome, { global: { stubs } });
    vi.advanceTimersByTime(2000);
    await flushPromises();
    expect(wrapper.find(".dlg").exists()).toBe(true);
    expect(wrapper.text()).toContain("Why set it up?");
    vi.useRealTimers();
  });

  it("stays away once an account is linked", async () => {
    storeAuth().setCurrentUser({ id: 5, ra_username: "ash" } as never);
    const wrapper = mount(RAWelcome, { global: { stubs } });
    vi.advanceTimersByTime(2000);
    await flushPromises();
    expect(wrapper.find(".dlg").exists()).toBe(false);
    vi.useRealTimers();
  });

  it("waits while the What's new popup is open", async () => {
    const { raWelcomeOpen, releaseNotesOpen } = useStartupDialogs();
    releaseNotesOpen.value = true;
    storeAuth().setCurrentUser({ id: 5, ra_username: null } as never);
    const wrapper = mount(RAWelcome, { global: { stubs } });
    vi.advanceTimersByTime(2000);
    await flushPromises();
    expect(wrapper.find(".dlg").exists()).toBe(false);

    releaseNotesOpen.value = false;
    await flushPromises();
    vi.advanceTimersByTime(2000);
    await flushPromises();
    expect(wrapper.find(".dlg").exists()).toBe(true);
    expect(raWelcomeOpen.value).toBe(true);
    vi.useRealTimers();
  });
});
