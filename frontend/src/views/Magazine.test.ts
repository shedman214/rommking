import { flushPromises, shallowMount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import gamingNewsApi from "@/services/api/gamingNews";
import storePlatforms from "@/stores/platforms";
import { platformFixture } from "@/utils/platform.fixtures";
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
  setActivePinia(createPinia());
  vi.mocked(gamingNewsApi.getNews).mockReset();
});

function holdPlatforms(...slugs: string[]) {
  storePlatforms().allPlatforms = slugs.map((slug, id) =>
    platformFixture({
      id,
      slug,
      display_name: slug.toUpperCase(),
      rom_count: 5,
    }),
  );
}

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

  it("leads with a picture cover story and keeps publisher images private", async () => {
    vi.mocked(gamingNewsApi.getNews).mockResolvedValue([
      source,
      {
        id: "ign",
        name: "IGN",
        website: "https://www.ign.com/",
        articles: [
          {
            title: "Big reveal",
            url: "https://www.ign.com/articles/big-reveal",
            published_at: "2026-12-29T10:00:00Z",
            image_url: "https://assets-prd.ignimgs.com/reveal.jpg",
            summary: "Everything we saw.",
          },
        ],
        fetched_at: "2026-12-29T10:05:00Z",
        stale: false,
      },
    ]);
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    const cover = wrapper.get(".r-press__cover-story-link");
    expect(cover.attributes("href")).toBe(
      "https://www.ign.com/articles/big-reveal",
    );
    expect(cover.text()).toContain("Big reveal");
    const img = cover.get("img");
    expect(img.attributes("referrerpolicy")).toBe("no-referrer");
    wrapper.unmount();
  });

  it("fills the cover sidebar with distinct headlines from every feed", async () => {
    const cover = {
      title: "Cover",
      url: "https://www.pcgamer.com/cover",
      published_at: "2026-12-30T12:00:00Z",
      image_url: "https://cdn.example.com/cover.jpg",
    };
    const article = (title: string) => ({
      title,
      url: `https://example.com/${title}`,
      published_at: null,
    });
    vi.mocked(gamingNewsApi.getNews).mockResolvedValue([
      { ...source, articles: [article("retro-one"), article("retro-two")] },
      {
        ...source,
        id: "game-informer",
        articles: [article("gi-one"), article("retro-two"), article("gi-two")],
      },
      { ...source, id: "ign", articles: [article("ign-one")] },
      {
        ...source,
        id: "pc-gamer",
        articles: [cover, article("pc-one"), article("pc-two")],
      },
    ]);
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    expect(wrapper.get(".r-press__cover-story-link").attributes("href")).toBe(
      cover.url,
    );
    const links = wrapper.findAll(".r-press__cover-lines a");
    expect(links.map((link) => link.attributes("href"))).toEqual(
      ["retro-one", "gi-one", "ign-one", "pc-one", "retro-two"].map(
        (title) => article(title).url,
      ),
    );
    wrapper.unmount();
  });

  it("does not repeat shared article URLs when feeds overlap", async () => {
    const shared = {
      title: "Shared headline",
      url: "https://example.com/shared",
      published_at: null,
    };
    vi.mocked(gamingNewsApi.getNews).mockResolvedValue([
      {
        ...source,
        articles: [
          {
            title: "Cover",
            url: "https://example.com/cover",
            published_at: null,
            image_url: "https://example.com/cover.jpg",
          },
          shared,
        ],
      },
      { ...source, id: "ign", articles: [shared] },
    ]);
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    expect(wrapper.findAll(".r-press__cover-lines a")).toHaveLength(1);
    wrapper.unmount();
  });

  it("uses a full-width cover if there are too few supporting headlines", async () => {
    vi.mocked(gamingNewsApi.getNews).mockResolvedValue([
      {
        ...source,
        articles: [
          {
            title: "Cover",
            url: "https://example.com/cover",
            published_at: null,
            image_url: "https://example.com/cover.jpg",
          },
        ],
      },
    ]);
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    expect(wrapper.find(".r-press__cover-story--wide").exists()).toBe(true);
    expect(wrapper.find(".r-press__cover-lines").exists()).toBe(false);
    wrapper.unmount();
  });

  it("swaps a broken picture for a pixel tile", async () => {
    vi.mocked(gamingNewsApi.getNews).mockResolvedValue([
      {
        ...source,
        articles: [
          {
            title: "New Sets: Xanadu",
            url: "https://retroachievements.org/game/4706",
            published_at: null,
            image_url: "https://media.retroachievements.org/Images/1.png",
            summary: null,
          },
        ],
      },
    ]);
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    const story = wrapper.get(".r-press__story");
    await story.get("img").trigger("error");
    expect(story.find("img").exists()).toBe(false);
    expect(story.get(".r-press__tile").text()).toBe("🏆");
    wrapper.unmount();
  });

  it("shows three weekly fun facts with article and video links", async () => {
    vi.mocked(gamingNewsApi.getNews).mockResolvedValue([source]);
    holdPlatforms("n64", "snes", "psx", "gb");
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    const facts = wrapper.findAll(".r-press__fact");
    expect(facts).toHaveLength(3);
    expect(wrapper.text()).toContain("magazine.facts-title");
    for (const fact of facts) {
      const [article, video] = fact.findAll("a");
      if (!article || !video) throw new Error("fact links missing");
      expect(article.attributes("href")).toMatch(
        /^https:\/\/en\.wikipedia\.org\/wiki\//,
      );
      expect(video.attributes("href")).toMatch(
        /^https:\/\/www\.youtube\.com\/results\?search_query=/,
      );
      expect(article.attributes("rel")).toBe("noopener noreferrer");
      expect(fact.get(".r-press__fact-tag").text()).toMatch(
        /^(N64|SNES|PSX|GB)/,
      );
    }
    wrapper.unmount();
  });

  it("hides fun facts until the library has a matching console", async () => {
    vi.mocked(gamingNewsApi.getNews).mockResolvedValue([source]);
    holdPlatforms("not-a-console");
    const wrapper = shallowMount(Magazine);
    await flushPromises();
    expect(wrapper.find(".r-press__facts").exists()).toBe(false);
    wrapper.unmount();
  });
});
