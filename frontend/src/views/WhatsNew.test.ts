import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setStorageUser } from "@/composables/useUserLocalStorage";
import WhatsNew from "./WhatsNew.vue";

const releases = vi.hoisted(() => ({
  fetchReleases: vi.fn(),
  serverHasNewBuild: vi.fn(),
}));

vi.mock("vue-i18n");
vi.mock("@/composables/usePageTitle", () => ({ usePageTitle: () => {} }));
vi.mock("@/utils/rommkingReleases", () => releases);

const stubs = {
  RButton: {
    emits: ["click"],
    template: "<button @click=\"$emit('click')\"><slot /></button>",
  },
  RIcon: true,
  RSpinner: true,
  RouterLink: {
    props: ["to"],
    template: '<a :href="to"><slot /></a>',
  },
};

const NOTES = [
  {
    id: "2",
    date: "2026-12-31",
    title: "Second",
    emoji: "🎉",
    new: ["Shiny thing"],
    images: [{ src: "/rommking-releases/a.webp", alt: "The shiny thing" }],
    links: [{ label: "Guide: Shiny", to: "/guide#shiny" }],
    fixed: ["A bug"],
  },
  { id: "1", date: "2026-12-30", title: "First", changed: ["Moved"] },
];

describe("What's new page", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    setStorageUser(5);
    releases.fetchReleases.mockReset().mockResolvedValue(NOTES);
    releases.serverHasNewBuild.mockReset().mockResolvedValue(false);
  });

  it("lists every release newest first and marks the installed one", async () => {
    const wrapper = mount(WhatsNew, { global: { stubs } });
    await flushPromises();
    const titles = wrapper.findAll(".r-wn__title").map((h) => h.text());
    expect(titles[0]).toContain("Second");
    expect(titles[0]).toContain("common.release-notes-installed");
    expect(titles[1]).toContain("First");
    expect(titles[1]).not.toContain("common.release-notes-installed");
    expect(wrapper.text()).toContain("common.release-notes-latest");
    expect(wrapper.text()).toContain("Shiny thing");
    expect(wrapper.text()).toContain("common.release-notes-fixed");
    expect(wrapper.text()).toContain("Moved");
    // Reading the page acknowledges the notes for the popup.
    expect(localStorage.getItem("user:5:romking:release-seen")).toBe("2");
  });

  it("offers a reload when a newer build is live", async () => {
    releases.serverHasNewBuild.mockResolvedValue(true);
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const wrapper = mount(WhatsNew, { global: { stubs } });
    await flushPromises();
    expect(wrapper.text()).toContain("common.release-notes-newer");
    expect(wrapper.text()).not.toContain("common.release-notes-installed");
    expect(localStorage.getItem("user:5:romking:release-seen")).not.toBe("2");
    await wrapper.find("button").trigger("click");
    expect(reload).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("shows each release's emoji, pictures and links", async () => {
    const wrapper = mount(WhatsNew, { global: { stubs } });
    await flushPromises();
    const [second, first] = wrapper.findAll(".r-wn__release");
    expect(second!.find(".r-wn__title").text()).toContain("🎉");
    expect(second!.text()).toContain("✨");
    const img = second!.find(".r-wn__image img");
    expect(img.attributes("src")).toBe("/rommking-releases/a.webp");
    expect(img.attributes("alt")).toBe("The shiny thing");
    const link = second!.find(".r-wn__link");
    expect(link.attributes("href")).toBe("/guide#shiny");
    expect(link.text()).toContain("Guide: Shiny");
    expect(first!.find(".r-wn__images").exists()).toBe(false);
    expect(first!.find(".r-wn__links").exists()).toBe(false);
  });
});
