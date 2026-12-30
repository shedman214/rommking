import { flushPromises, shallowMount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import gamingNewsApi from "@/services/api/gamingNews";
import Magazine from "./Magazine.vue";

vi.mock("vue-i18n");
vi.mock("@/composables/usePageTitle", () => ({ usePageTitle: vi.fn() }));
vi.mock("@/services/api/gamingNews", () => ({
  default: { getNews: vi.fn() },
}));

const issueTitle = "November 2026 RANews";
const source = {
  id: "retro",
  name: "RetroAchievements",
  website: "https://news.retroachievements.org/",
  articles: [
    {
      title: issueTitle,
      url: "https://retroachievements.org/forums/topic/38763",
      published_at: null,
    },
  ],
  fetched_at: null,
  stale: false,
};

beforeEach(() => {
  vi.mocked(gamingNewsApi.getNews).mockReset();
});

describe("Arcade Press", () => {
  it("links to the current magazine and publisher announcements", async () => {
    vi.mocked(gamingNewsApi.getNews).mockResolvedValue([source]);
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    expect(wrapper.text()).toContain(issueTitle);
    expect(wrapper.get(".r-press__magazine-link").attributes("href")).toBe(
      source.website,
    );
    expect(wrapper.get(".r-press__issue").attributes("rel")).toBe(
      "noopener noreferrer",
    );
    wrapper.unmount();
  });

  it("preserves cached headlines and labels a stale publisher", async () => {
    vi.mocked(gamingNewsApi.getNews).mockResolvedValue([
      { ...source, stale: true },
    ]);
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    expect(wrapper.text()).toContain("magazine.stale");
    expect(wrapper.text()).toContain(issueTitle);
    wrapper.unmount();
  });

  it("checks again automatically while the page is visible", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    const getNews = vi.mocked(gamingNewsApi.getNews);
    getNews.mockResolvedValue([source]);
    const wrapper = shallowMount(Magazine);
    try {
      await flushPromises();
      expect(getNews).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(getNews).toHaveBeenCalledTimes(2);
    } finally {
      wrapper.unmount();
      vi.useRealTimers();
    }
  });

  it("displays a failure without hiding the official magazine link", async () => {
    vi.mocked(gamingNewsApi.getNews).mockRejectedValue(new Error("offline"));
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "magazine.load-error",
    );
    expect(wrapper.find(".r-press__magazine-link").exists()).toBe(true);
    wrapper.unmount();
  });
});
