import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { romFixture } from "@/utils/rom.fixtures";
import HomeCinema from "./HomeCinema.vue";

const { observeVisibility } = vi.hoisted(() => ({
  observeVisibility: vi.fn(),
}));
vi.mock("@vueuse/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vueuse/core")>()),
  useIntersectionObserver: observeVisibility,
}));
vi.mock("vue-i18n");
vi.mock("@/lib", () => ({
  RButton: { template: "<button><slot /></button>" },
  RSelect: { template: "<div class='rotate-select' />" },
}));
vi.mock("@/plugins/router", () => ({ ROUTES: { ROM: "rom" } }));
vi.mock("@/components/GameCard", () => ({
  GameCard: { template: "<div />" },
}));
vi.mock("@/components/shared/GameCover.vue", () => ({
  default: { template: "<div />" },
}));
vi.mock("@/components/shared/PlatformIcon.vue", () => ({
  default: {
    props: ["slug", "size"],
    template: "<i class='platform-icon' :data-slug='slug' :data-size='size' />",
  },
}));

const cinema = ref(false);
const savedLayout = ref("");
const rotate = ref(10);
const order = ref("mix");
const { getCinemaRoms } = vi.hoisted(() => ({ getCinemaRoms: vi.fn() }));
vi.mock("@/services/api/rom", () => ({
  default: { getCinemaRoms },
  CINEMA_ORDERS: [
    "mix",
    "random",
    "release-old",
    "achievements",
    "favorites",
    "wishlist",
  ],
}));
vi.mock("@/composables/useUserLocalStorage", () => ({
  useUserLocalStorage: (key: string) =>
    key === "settings.homeLayout"
      ? savedLayout
      : key === "settings.homeCinemaRotate"
        ? rotate
        : key === "settings.homeCinemaOrder"
          ? order
          : cinema,
}));

function mountCinema() {
  return mount(HomeCinema, {
    props: {
      continueRoms: [
        romFixture({ id: 20, name: "Resume first" }),
        romFixture({ id: 21, name: "Resume second" }),
      ],
      roms: [
        romFixture({
          id: 1,
          name: "First",
          media_urls: { fanart: "/hero.jpg" },
        }),
        romFixture({ id: 2, name: "Second" }),
      ],
    },
    global: {
      stubs: {
        RouterLink: { template: "<a><slot /></a>" },
        RButton: {
          template: "<button><slot /></button>",
        },
      },
    },
  });
}

describe("HomeCinema", () => {
  beforeEach(() => {
    cinema.value = false;
    savedLayout.value = "";
    rotate.value = 10;
    order.value = "mix";
    getCinemaRoms.mockReset();
    observeVisibility.mockClear();
  });

  it("shows the whole library in the order the player picked", async () => {
    cinema.value = true;
    getCinemaRoms.mockResolvedValue([
      romFixture({ id: 9, name: "Oldest" }),
      romFixture({ id: 10, name: "Older" }),
    ]);
    const wrapper = mountCinema();
    expect(wrapper.get("h2").text()).toBe("First");
    expect(getCinemaRoms).not.toHaveBeenCalled();

    order.value = "release-old";
    await flushPromises();
    expect(getCinemaRoms).toHaveBeenCalledWith(
      "release-old",
      expect.any(AbortSignal),
    );
    expect(wrapper.get("h2").text()).toBe("Oldest");

    order.value = "mix";
    await flushPromises();
    expect(wrapper.get("h2").text()).toBe("First");
  });

  it("rotates only the Continue playing row without fetching library picks", async () => {
    cinema.value = true;
    order.value = "continue";
    const wrapper = mountCinema();
    expect(wrapper.get("h2").text()).toBe("Resume first");
    await wrapper
      .get('[aria-label="home.widget-anniversaries-next"]')
      .trigger("click");
    expect(wrapper.get("h2").text()).toBe("Resume second");
    expect(getCinemaRoms).not.toHaveBeenCalled();

    await wrapper.setProps({ continueRoms: [] });
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe("common.no-results");
    await wrapper.setProps({
      continueRoms: [romFixture({ id: 22, name: "New recent game" })],
    });
    expect(wrapper.get("h2").text()).toBe("New recent game");

    order.value = "mix";
    await nextTick();
    expect(wrapper.get("h2").text()).toBe("First");
    wrapper.unmount();
  });

  it("shows only RA picks without falling back while loading or empty", async () => {
    cinema.value = true;
    order.value = "achievements";
    getCinemaRoms.mockResolvedValueOnce([
      romFixture({ id: 31, name: "Achievement game" }),
      romFixture({ id: 32, name: "Another achievement game" }),
    ]);
    const wrapper = mountCinema();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe("common.loading");
    await flushPromises();
    expect(getCinemaRoms).toHaveBeenCalledWith(
      "achievements",
      expect.any(AbortSignal),
    );
    expect(wrapper.get("h2").text()).toBe("Achievement game");
    await wrapper
      .get('[aria-label="home.widget-anniversaries-next"]')
      .trigger("click");
    expect(wrapper.get("h2").text()).toBe("Another achievement game");

    order.value = "mix";
    await nextTick();
    expect(wrapper.get("h2").text()).toBe("First");

    getCinemaRoms.mockResolvedValueOnce([]);
    order.value = "achievements";
    await flushPromises();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe("common.no-results");
    wrapper.unmount();
  });

  it("does not show unrelated games when RA picks fail", async () => {
    cinema.value = true;
    order.value = "achievements";
    getCinemaRoms.mockRejectedValueOnce(new Error("offline"));
    const wrapper = mountCinema();

    await flushPromises();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe(
      "home.cinema-achievements-unavailable",
    );
    wrapper.unmount();
  });

  it("rotates favorites without falling back to unrelated games", async () => {
    cinema.value = true;
    order.value = "favorites";
    getCinemaRoms.mockResolvedValueOnce([
      romFixture({ id: 41, name: "Favorite first" }),
      romFixture({ id: 42, name: "Favorite second" }),
    ]);
    const wrapper = mountCinema();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe("common.loading");
    await flushPromises();
    expect(getCinemaRoms).toHaveBeenCalledWith(
      "favorites",
      expect.any(AbortSignal),
    );
    expect(wrapper.get("h2").text()).toBe("Favorite first");
    await wrapper
      .get('[aria-label="home.widget-anniversaries-next"]')
      .trigger("click");
    expect(wrapper.get("h2").text()).toBe("Favorite second");

    order.value = "mix";
    await nextTick();
    expect(wrapper.get("h2").text()).toBe("First");
    getCinemaRoms.mockResolvedValueOnce([]);
    order.value = "favorites";
    await flushPromises();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe("common.no-results");
    wrapper.unmount();
  });

  it("keeps the banner empty if favorites cannot load", async () => {
    cinema.value = true;
    order.value = "favorites";
    getCinemaRoms.mockRejectedValueOnce(new Error("offline"));
    const wrapper = mountCinema();
    await flushPromises();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe("common.unknown-error");
    wrapper.unmount();
  });

  it("shows only Want to play games and refreshes when selected again", async () => {
    cinema.value = true;
    order.value = "wishlist";
    getCinemaRoms.mockResolvedValueOnce([
      romFixture({ id: 51, name: "Want first" }),
      romFixture({ id: 52, name: "Want second" }),
    ]);
    const wrapper = mountCinema();
    expect(wrapper.get('[role="status"]').text()).toBe("common.loading");
    await flushPromises();
    expect(getCinemaRoms).toHaveBeenCalledWith(
      "wishlist",
      expect.any(AbortSignal),
    );
    expect(wrapper.get("h2").text()).toBe("Want first");
    await wrapper
      .get('[aria-label="home.widget-anniversaries-next"]')
      .trigger("click");
    expect(wrapper.get("h2").text()).toBe("Want second");

    order.value = "mix";
    await nextTick();
    expect(wrapper.get("h2").text()).toBe("First");

    getCinemaRoms.mockResolvedValueOnce([]);
    order.value = "wishlist";
    await flushPromises();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe("common.no-results");
    wrapper.unmount();
  });

  it("does not substitute unrelated games when the wishlist fails", async () => {
    cinema.value = true;
    order.value = "wishlist";
    getCinemaRoms.mockRejectedValueOnce(new Error("offline"));
    const wrapper = mountCinema();
    await flushPromises();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe("common.unknown-error");
    wrapper.unmount();
  });

  it("only loads library picks for a cinematic layout", async () => {
    order.value = "release-old";
    getCinemaRoms.mockResolvedValue([romFixture({ id: 9, name: "Oldest" })]);
    const wrapper = mountCinema();
    await flushPromises();
    expect(getCinemaRoms).not.toHaveBeenCalled();

    savedLayout.value = "handheld";
    await flushPromises();
    expect(getCinemaRoms).not.toHaveBeenCalled();

    savedLayout.value = "cinema";
    await flushPromises();
    expect(wrapper.get("h2").text()).toBe("Oldest");
    expect(getCinemaRoms).toHaveBeenCalledTimes(1);

    savedLayout.value = "cover-flow";
    await flushPromises();
    expect(getCinemaRoms).toHaveBeenCalledTimes(1);
  });

  it("cancels obsolete picks and ignores late results", async () => {
    cinema.value = true;
    order.value = "release-old";
    let finish!: (roms: ReturnType<typeof romFixture>[]) => void;
    getCinemaRoms.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const wrapper = mountCinema();
    const signal = getCinemaRoms.mock.calls[0]![1] as AbortSignal;
    expect(signal.aborted).toBe(false);

    savedLayout.value = "classic";
    await nextTick();
    expect(signal.aborted).toBe(true);
    finish([romFixture({ id: 9, name: "Obsolete" })]);
    await flushPromises();

    order.value = "mix";
    savedLayout.value = "cinema";
    await nextTick();
    expect(wrapper.get("h2").text()).toBe("First");
  });

  it("pauses rotation offscreen and resumes when visible", async () => {
    vi.useFakeTimers();
    try {
      cinema.value = true;
      const wrapper = mountCinema();
      const visibility = observeVisibility.mock.calls[0]![1] as (
        entries: Pick<IntersectionObserverEntry, "isIntersecting">[],
      ) => void;
      visibility([{ isIntersecting: false }]);
      await nextTick();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(wrapper.get("h2").text()).toBe("First");

      visibility([{ isIntersecting: true }]);
      await nextTick();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(wrapper.get("h2").text()).toBe("Second");
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the console's logo next to its name, or its icon", async () => {
    cinema.value = true;
    const wrapper = mountCinema();
    const logo = wrapper.get(".r-home-cinema__platform-logo img");
    expect(logo.attributes("src")).toMatch(/\/platform-logos\/.*\.png$/);
    expect(wrapper.find(".platform-icon").exists()).toBe(false);

    await logo.trigger("error");
    const icon = wrapper.get(".r-home-cinema__platform .platform-icon");
    expect(icon.attributes("data-size")).toBe("1.4em");
  });

  it("keeps the home pick when the library can't be read", async () => {
    cinema.value = true;
    order.value = "random";
    getCinemaRoms.mockRejectedValue(new Error("offline"));
    const wrapper = mountCinema();
    await flushPromises();
    expect(wrapper.get("h2").text()).toBe("First");
  });

  it("moves to the next game every 10 seconds unless turned off", async () => {
    vi.useFakeTimers();
    try {
      cinema.value = true;
      const wrapper = mountCinema();
      expect(wrapper.get("h2").text()).toBe("First");
      await vi.advanceTimersByTimeAsync(9_000);
      expect(wrapper.get("h2").text()).toBe("First");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(wrapper.get("h2").text()).toBe("Second");

      await wrapper.get(".r-home-cinema__hero").trigger("mouseenter");
      await vi.advanceTimersByTimeAsync(30_000);
      expect(wrapper.get("h2").text()).toBe("Second");
      await wrapper.get(".r-home-cinema__hero").trigger("mouseleave");

      rotate.value = 0;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(wrapper.get("h2").text()).toBe("Second");
      wrapper.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("switches from Classic to Cinema and back", async () => {
    const wrapper = mountCinema();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);

    await wrapper.get('[data-layout="cinema"]').trigger("click");
    expect(savedLayout.value).toBe("cinema");
    expect(wrapper.get("h2").text()).toBe("First");
    expect(wrapper.get("img").attributes("src")).toBe(
      "/assets/romm/resources/roms/0/1/fanart/fanart.webp",
    );

    await wrapper.get('[data-layout="classic"]').trigger("click");
    expect(savedLayout.value).toBe("classic");
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
  });

  it("cycles between visible featured games", async () => {
    cinema.value = true;
    const wrapper = mountCinema();

    await wrapper
      .get('[aria-label="home.widget-anniversaries-next"]')
      .trigger("click");
    expect(wrapper.get("h2").text()).toBe("Second");
    // No provider art or screenshot: only the page banner is tried.
    expect(wrapper.get("img").attributes("src")).toBe(
      "/assets/romm/resources/roms/0/2/fanart/fanart.webp",
    );

    await wrapper
      .get('[aria-label="home.widget-anniversaries-next"]')
      .trigger("click");
    expect(wrapper.get("h2").text()).toBe("First");
  });

  it("retains the previous Cinema preference", () => {
    cinema.value = true;
    const wrapper = mountCinema();
    expect(wrapper.get("h2").text()).toBe("First");
    expect(wrapper.emitted("layout")).toEqual([["cinema"]]);
  });

  it("displays real game card slots in Cover Flow", async () => {
    const wrapper = mountCinema();
    await wrapper.get('[data-layout="cover-flow"]').trigger("click");
    expect(savedLayout.value).toBe("cover-flow");
    expect(wrapper.findAll(".r-home-cinema__flow-item")).toHaveLength(2);
    expect(wrapper.get("h2").text()).toBe("First");
    await wrapper
      .get('[aria-label="home.widget-anniversaries-next"]')
      .trigger("click");
    expect(wrapper.get("h2").text()).toBe("Second");
  });

  it("selects and restores TV mode without fetching cinema picks", async () => {
    const wrapper = mountCinema();
    await wrapper.get('[data-layout="tv"]').trigger("click");
    expect(savedLayout.value).toBe("tv");
    expect(wrapper.emitted("layout")?.at(-1)).toEqual(["tv"]);
    expect(getCinemaRoms).not.toHaveBeenCalled();
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
    wrapper.unmount();

    const restored = mountCinema();
    expect(restored.emitted("layout")).toEqual([["tv"]]);
    expect(restored.get('[data-layout="tv"]').attributes("aria-pressed")).toBe(
      "true",
    );
  });

  it("selects Handheld without displaying a cinematic hero", async () => {
    const wrapper = mountCinema();
    await wrapper.get('[data-layout="handheld"]').trigger("click");
    expect(savedLayout.value).toBe("handheld");
    expect(wrapper.emitted("layout")?.at(-1)).toEqual(["handheld"]);
    expect(wrapper.find(".r-home-cinema__hero").exists()).toBe(false);
  });

  it("keeps the hero usable when the backdrop fails", async () => {
    cinema.value = true;
    const wrapper = mountCinema();
    const backdrop = () => wrapper.find(".r-home-cinema__backdrop");
    expect(backdrop().attributes("src")).toMatch(
      /\/roms\/\d+\/1\/fanart\/fanart\.webp$/,
    );
    await backdrop().trigger("error");
    expect(backdrop().attributes("src")).toBe("/hero.jpg");
    await backdrop().trigger("error");
    expect(backdrop().exists()).toBe(false);
    expect(wrapper.get("h2").text()).toBe("First");
  });
});
