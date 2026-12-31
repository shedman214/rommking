import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStartupDialogs } from "@/composables/useStartupDialogs";
import { setStorageUser } from "@/composables/useUserLocalStorage";
import storeAuth from "@/stores/auth";
import storePlaying from "@/stores/playing";
import ReleaseNotes from "./ReleaseNotes.vue";

vi.mock("vue-i18n");

const push = vi.hoisted(() => vi.fn());
vi.mock("vue-router", () => ({ useRouter: () => ({ push }) }));

// The guide gate reads per-user UI settings; here the guide is already read.
vi.mock("@/composables/useGuideGate", async () => {
  const { ref } = await import("vue");
  return {
    useGuideGate: () => ({ mustReadGuide: ref(false), acknowledge: () => {} }),
  };
});

const stubs = {
  RDialog: {
    props: { modelValue: { type: Boolean, default: false } },
    template:
      '<div v-if="modelValue" class="dlg"><slot name="header" /><slot name="content" /><slot name="footer" /></div>',
  },
};

const NOTES = [
  {
    id: "3",
    date: "2026-12-31",
    title: "Third",
    emoji: "🎉",
    new: ["Shiny thing"],
    images: [{ src: "/rommking-releases/a.webp", alt: "The shiny thing" }],
    links: [{ label: "Guide: Shiny", to: "/guide#shiny" }],
  },
  { id: "2", date: "2026-12-30", title: "Second", fixed: ["A bug"] },
  { id: "1", date: "2026-12-29", title: "First" },
];

function serve(indexScript = "/assets/index-old.js") {
  return vi.fn((url: string) =>
    Promise.resolve(
      url.endsWith("rommking-releases.json")
        ? new Response(JSON.stringify(NOTES), { status: 200 })
        : new Response(`<script type="module" src="${indexScript}"></script>`, {
            status: 200,
          }),
    ),
  );
}

async function mountSignedIn() {
  setStorageUser(5);
  storeAuth().setCurrentUser({ id: 5 } as never);
  const wrapper = mount(ReleaseNotes, { global: { stubs } });
  vi.advanceTimersByTime(2000);
  await flushPromises();
  return wrapper;
}

function acknowledgeButton(wrapper: ReturnType<typeof mount>) {
  const button = wrapper
    .findAll("button")
    .find((b) => b.text().includes("common.release-notes-acknowledge"));
  if (!button) throw Error("No Acknowledge button");
  return button;
}

describe("ReleaseNotes", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    useStartupDialogs().raWelcomeOpen.value = false;
    useStartupDialogs().releaseNotesOpen.value = false;
    vi.useFakeTimers();
    // jsdom reports itself as automated; the popup skips automated browsers.
    Object.defineProperty(navigator, "webdriver", {
      value: false,
      configurable: true,
    });
    const script = document.createElement("script");
    script.type = "module";
    script.src = "/assets/index-old.js";
    script.dataset.test = "entry";
    document.head.appendChild(script);
  });

  afterEach(() => {
    document.querySelector('script[data-test="entry"]')?.remove();
    setStorageUser(null);
    vi.useRealTimers();
  });

  it("shows unseen releases and remembers the acknowledgement", async () => {
    localStorage.setItem("user:5:romking:release-seen", "1");
    vi.stubGlobal("fetch", serve());
    const wrapper = await mountSignedIn();
    expect(wrapper.find(".dlg").exists()).toBe(true);
    expect(wrapper.text()).toContain("Third");
    expect(wrapper.text()).toContain("Second");
    expect(wrapper.text()).not.toContain("First");

    await acknowledgeButton(wrapper).trigger("click");
    await flushPromises();
    expect(wrapper.find(".dlg").exists()).toBe(false);
    expect(localStorage.getItem("user:5:romking:release-seen")).toBe("3");
  });

  it("shows a release's picture and opens its links", async () => {
    localStorage.setItem("user:5:romking:release-seen", "2");
    vi.stubGlobal("fetch", serve());
    const wrapper = await mountSignedIn();
    expect(wrapper.text()).toContain("🎉");
    expect(wrapper.text()).toContain("✨");
    expect(wrapper.find(".r-relnotes__image").attributes("alt")).toBe(
      "The shiny thing",
    );
    const link = wrapper
      .findAll("button")
      .find((b) => b.text().includes("Guide: Shiny"));
    await link!.trigger("click");
    await flushPromises();
    expect(push).toHaveBeenCalledWith("/guide#shiny");
    expect(localStorage.getItem("user:5:romking:release-seen")).toBe("3");
    expect(wrapper.find(".dlg").exists()).toBe(false);
  });

  it("stays closed when the latest was already acknowledged", async () => {
    localStorage.setItem("user:5:romking:release-seen", "3");
    vi.stubGlobal("fetch", serve());
    const wrapper = await mountSignedIn();
    expect(wrapper.find(".dlg").exists()).toBe(false);
  });

  it("waits for a game to end before opening", async () => {
    storePlaying().setPlaying(true);
    vi.stubGlobal("fetch", serve());
    const wrapper = await mountSignedIn();
    expect(wrapper.find(".dlg").exists()).toBe(false);

    storePlaying().setPlaying(false);
    await flushPromises();
    expect(wrapper.find(".dlg").exists()).toBe(true);
  });

  it("takes turns with the RetroAchievements welcome", async () => {
    const { raWelcomeOpen, releaseNotesOpen } = useStartupDialogs();
    raWelcomeOpen.value = true;
    vi.stubGlobal("fetch", serve());
    const wrapper = await mountSignedIn();
    expect(wrapper.find(".dlg").exists()).toBe(false);

    raWelcomeOpen.value = false;
    await flushPromises();
    expect(wrapper.find(".dlg").exists()).toBe(true);
    expect(releaseNotesOpen.value).toBe(true);
  });

  it("offers a reload when a new build goes live", async () => {
    localStorage.setItem("user:5:romking:release-seen", "3");
    vi.stubGlobal("fetch", serve("/assets/index-new.js"));
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const wrapper = await mountSignedIn();
    expect(wrapper.find(".dlg").exists()).toBe(false);

    vi.advanceTimersByTime(5 * 60 * 1000);
    await flushPromises();
    expect(wrapper.find(".dlg").exists()).toBe(true);
    expect(wrapper.text()).toContain("common.release-notes-updated");

    await acknowledgeButton(wrapper).trigger("click");
    expect(reload).toHaveBeenCalled();
  });
});
