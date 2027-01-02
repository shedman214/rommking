/* eslint-disable vue/one-component-per-file */
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { SKELETON_DELAY_MS } from "@/composables/useLoadingPhase";
import {
  useStreamingStore,
  type JoinableSession,
} from "@/islands/streaming/store";
import {
  RECENT_PLAYED_ROMS_LIMIT,
  RECENT_ROMS_LIMIT,
  RECOMMENDED_ROMS_LIMIT,
} from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import storeCollections, { type Collection } from "@/stores/collections";
import storePlatforms, { type Platform } from "@/stores/platforms";
import storeRoms, { type SimpleRom } from "@/stores/roms";
import { collectionFixture } from "@/utils/collection.fixtures";
import { platformFixture } from "@/utils/platform.fixtures";
import { romFixture } from "@/utils/rom.fixtures";
import { userFixture } from "@/utils/user.fixtures";
import Home from "./Home.vue";

vi.mock("vue-i18n", () => ({
  useI18n: () => ({
    // Renders interpolated values alongside the key, so a caption that drops
    // its parameter fails here instead of passing on the bare key.
    t: (key: string, params?: unknown[]) =>
      [key, ...(params ?? [])].filter(Boolean).join(":"),
  }),
}));

const { getLibraryInfo, getRecommendedRoms, getRoms, loadDiscoveryRoms } =
  vi.hoisted(() => ({
    getLibraryInfo: vi.fn(),
    getRecommendedRoms: vi.fn(),
    getRoms: vi.fn(),
    loadDiscoveryRoms: vi.fn(),
  }));

vi.mock("@/components/Home/gameDiscovery", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/Home/gameDiscovery")>()),
  loadDiscoveryRoms,
}));

vi.mock("@/services/api/setup", () => ({
  default: { getLibraryInfo },
}));

// Stub the row requests while retaining the real request limits.
vi.mock("@/services/api/rom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api/rom")>();
  return {
    ...actual,
    default: { ...actual.default, getRecommendedRoms, getRoms },
  };
});

vi.mock("@/lib", () => ({
  RButton: defineComponent({ template: "<button><slot /></button>" }),
  RChip: defineComponent({ template: "<span><slot /></span>" }),
  RDivider: defineComponent({ template: "<hr />" }),
  RIcon: defineComponent({ template: "<i />" }),
  RSkeletonBlock: defineComponent({ template: "<div />" }),
}));

vi.mock("@/components/Collections/CollectionTile.vue", () => ({
  default: defineComponent({ template: "<div />" }),
}));

vi.mock("@/components/GameCard", () => ({
  GameCard: defineComponent({
    props: { size: { type: String, default: "md" } },
    template: '<div :data-card-size="size" />',
  }),
  GameCardSkeleton: defineComponent({
    template: '<div data-test="game-skeleton" />',
  }),
}));

vi.mock("@/components/shared/CardRow.vue", () => ({
  default: defineComponent({
    props: {
      title: { type: String, default: "" },
      count: { type: Number, default: undefined },
    },
    // Surfaces the count, so a test can tell which rows withhold it while the
    // list behind them is still in flight.
    template:
      '<section><h2>{{ title }}</h2><span data-test="row-count">{{ count }}</span><slot /></section>',
  }),
}));

vi.mock("@/islands/streaming/components/LiveSessionCard.vue", () => ({
  default: defineComponent({ template: "<div data-test='live' />" }),
}));

vi.mock("@/components/Home/HomeRowOrder.vue", () => ({
  default: defineComponent({
    emits: ["update:modelValue"],
    template: `<div><button data-test="reorder" @click="$emit('update:modelValue', ['platforms', 'recent'])" /><slot name="options" /></div>`,
  }),
}));

vi.mock("@/components/Home/HomeCinema.vue", () => ({
  default: defineComponent({
    props: { roms: { type: Array, required: true } },
    emits: ["layout"],
    template: `<div><button data-test="home-cinema" @click="$emit('layout', 'handheld')">{{ roms.length }}</button><button data-test="tv-mode" @click="$emit('layout', 'tv')" /><button data-test="classic-mode" @click="$emit('layout', 'classic')" /></div>`,
  }),
}));

vi.mock("@/components/Home/HomeTvSpotlight.vue", () => ({
  default: defineComponent({
    props: { rom: { type: Object, required: true } },
    template: '<div data-test="tv-spotlight">{{ rom.id }}</div>',
  }),
}));

vi.mock("@/components/Home/Widgets/WidgetBar.vue", () => ({
  default: defineComponent({ template: "<div />" }),
}));

vi.mock("@/components/Platforms/PlatformTile.vue", () => ({
  default: defineComponent({ template: "<div />" }),
}));

vi.mock("@/composables/useGridNav", () => ({
  useGridNav: vi.fn(),
}));

const showSmartCollections = ref(false);

vi.mock("@/composables/useUISettings", () => ({
  useUISettings: () => ({
    showHomeWidgets: ref(true),
    showRecentRoms: ref(true),
    showContinuePlaying: ref(true),
    showRecommendations: ref(true),
    showPlatforms: ref(true),
    showCollections: ref(true),
    showSmartCollections,
    showVirtualCollections: ref(false),
    virtualCollectionType: ref("collection"),
  }),
}));

function platform(id: number): Platform {
  return platformFixture({
    id,
    name: `Platform ${id}`,
    slug: `platform-${id}`,
    rom_count: 12,
  });
}

function collection(id: number): Collection {
  return collectionFixture({ id, name: `Collection ${id}`, rom_count: 3 });
}

function rom(id: number): SimpleRom {
  return romFixture({ id, name: `Rom ${id}` });
}

/**
 * Resolve on a later microtask, the way a real request does. Anything
 * asserting on the home page's initial-load ordering has to see the
 * stores fill in after setup, not during it.
 */
async function afterRoundTrip<T>(populate: () => T): Promise<T> {
  await Promise.resolve();
  return populate();
}

/** Wire up every home page fetch; `populated` decides what comes back. */
function stubHomeFetches(populated: boolean) {
  const platforms = storePlatforms();
  const collections = storeCollections();
  const roms = storeRoms();

  vi.spyOn(platforms, "fetchPlatforms").mockImplementation(() => {
    platforms.fetchingPlatforms = true;
    return afterRoundTrip(() => {
      const loaded = populated ? [platform(1)] : [];
      platforms.set(loaded);
      platforms.fetchingPlatforms = false;
      return loaded;
    });
  });

  vi.spyOn(collections, "fetchCollections").mockImplementation(() => {
    collections.fetchingCollections = true;
    return afterRoundTrip(() => {
      const loaded = populated ? [collection(1)] : [];
      collections.setCollections(loaded);
      collections.fetchingCollections = false;
      return loaded;
    });
  });

  vi.spyOn(collections, "fetchSmartCollections").mockImplementation(() => {
    collections.fetchingSmartCollections = true;
    return afterRoundTrip(() => {
      collections.fetchingSmartCollections = false;
      return [];
    });
  });

  vi.spyOn(collections, "fetchVirtualCollections").mockImplementation(() => {
    collections.fetchingVirtualCollections = true;
    return afterRoundTrip(() => {
      collections.fetchingVirtualCollections = false;
      return [];
    });
  });

  vi.spyOn(roms, "fetchRecentRoms").mockImplementation(() =>
    afterRoundTrip(() => {
      const loaded = populated ? [rom(1)] : [];
      roms.setRecentRoms(loaded);
      return loaded;
    }),
  );

  vi.spyOn(roms, "fetchContinuePlayingRoms").mockImplementation(() =>
    afterRoundTrip(() => {
      const loaded = populated ? [rom(2)] : [];
      roms.setContinuePlayingRoms(loaded);
      return loaded;
    }),
  );

  return { platforms, collections, roms };
}

/** Hold every dashboard row in its loading state: a request that never settles
 *  leaves each `fetching*` flag set, since the view clears it in a `finally`. */
function holdRowsLoading() {
  const pending = () => new Promise<never>(() => {});
  const { platforms, collections, roms } = stubHomeFetches(true);

  platforms.fetchingPlatforms = true;
  vi.spyOn(platforms, "fetchPlatforms").mockImplementation(pending);
  collections.fetchingCollections = true;
  vi.spyOn(collections, "fetchCollections").mockImplementation(pending);

  vi.spyOn(roms, "fetchRecentRoms").mockImplementation(pending);
  vi.spyOn(roms, "fetchContinuePlayingRoms").mockImplementation(pending);
  getRecommendedRoms.mockReturnValue(pending());
}

function mountHome() {
  return mount(Home, {
    global: {
      stubs: { RouterLink: defineComponent({ template: "<a><slot /></a>" }) },
    },
  });
}

/** Mounts with every row still loading, past the delay before skeletons show. */
async function mountLoadingHome() {
  holdRowsLoading();
  vi.useFakeTimers();
  try {
    const wrapper = mountHome();
    await vi.advanceTimersByTimeAsync(SKELETON_DELAY_MS);
    return wrapper;
  } finally {
    vi.useRealTimers();
  }
}

/** The section a card row renders into, located by its heading. */
function findRow(wrapper: ReturnType<typeof mountHome>, title: string) {
  return wrapper.findAll("section").find((s) => s.text().startsWith(title));
}

describe("Home", () => {
  beforeEach(() => {
    localStorage.removeItem("settings.homeRowOrder");
    localStorage.removeItem("settings.showGameDiscovery");
    loadDiscoveryRoms.mockReset();
    loadDiscoveryRoms.mockResolvedValue([]);
    getLibraryInfo.mockReset();
    getLibraryInfo.mockResolvedValue({
      data: { library_ready: true, existing_platforms: [] },
    });
    showSmartCollections.value = false;
    getRoms.mockReset();
    getRoms.mockResolvedValue({ data: { items: [], total: 0 } });
    getRecommendedRoms.mockReset();
    getRecommendedRoms.mockResolvedValue({ data: [] });
  });

  it("never walks the filesystem for a populated library", async () => {
    stubHomeFetches(true);

    const wrapper = mountHome();

    expect(wrapper.find(".page-head-band").exists()).toBe(false);

    // Setup has run but nothing has resolved: the stores are still empty,
    // which is exactly the transient state that used to fire the request.
    expect(getLibraryInfo).not.toHaveBeenCalled();

    await flushPromises();

    expect(getLibraryInfo).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain("home.empty-headline");
    expect(wrapper.get('[data-test="home-cinema"]').text()).toBe("1");
  });

  it("uses smaller game cards in Handheld mode", async () => {
    stubHomeFetches(true);
    const wrapper = mountHome();
    await flushPromises();
    expect(wrapper.findAll('[data-card-size="md"]').length).toBeGreaterThan(0);

    await wrapper.get('[data-test="home-cinema"]').trigger("click");

    expect(wrapper.find(".r-home--handheld").exists()).toBe(true);
    expect(wrapper.findAll('[data-card-size="sm"]').length).toBeGreaterThan(0);
    expect(wrapper.find('[data-card-size="md"]').exists()).toBe(false);
  });

  it("prioritizes game rows in TV mode without overwriting the saved order", async () => {
    stubHomeFetches(true);
    const wrapper = mountHome();
    await flushPromises();
    await wrapper.get('[data-test="reorder"]').trigger("click");

    await wrapper.get('[data-test="tv-mode"]').trigger("click");
    expect(wrapper.find(".r-home--tv").exists()).toBe(true);
    expect(wrapper.get('[data-test="tv-spotlight"]').text()).toBe("1");
    const headings = wrapper.findAll("section h2").map((el) => el.text());
    const recent = "home.recently-added";
    expect(
      headings.findIndex((heading) => heading.startsWith(recent)),
    ).toBeLessThan(headings.indexOf("common.platforms"));
    expect(wrapper.find('[data-test="reorder"]').exists()).toBe(false);

    await wrapper.get('[data-test="classic-mode"]').trigger("click");
    expect(wrapper.find('[data-test="tv-spotlight"]').exists()).toBe(false);
    const restored = wrapper.findAll("section h2").map((el) => el.text());
    expect(restored.indexOf("common.platforms")).toBeLessThan(
      restored.findIndex((heading) => heading.startsWith(recent)),
    );
  });

  it("keeps Collections immediately above Smart collections", async () => {
    const { collections } = stubHomeFetches(true);
    showSmartCollections.value = true;
    collections.setSmartCollection([
      {
        ...collectionFixture({ id: 2, name: "Finish what you started" }),
        filter_criteria: {},
        filter_summary: "",
      },
    ]);
    getRoms.mockResolvedValue({ data: { items: [rom(3)], total: 1 } });

    const wrapper = mountHome();
    await flushPromises();

    const headings = wrapper.findAll("section h2").map((h) => h.text());
    const index = headings.indexOf("common.collections");
    expect(index).toBeGreaterThanOrEqual(0);
    expect(headings.slice(index, index + 3)).toEqual([
      "common.collections",
      "common.smart-collections",
      "Finish what you started",
    ]);
    wrapper.unmount();
  });

  it("shows discovery rows, keeps empty rows hidden and toggles the group", async () => {
    stubHomeFetches(true);
    storeAuth().setCurrentUser(userFixture());
    loadDiscoveryRoms.mockImplementation((kind: string) =>
      Promise.resolve(kind === "hidden-gems" ? [rom(6)] : []),
    );
    const wrapper = mountHome();
    await flushPromises();

    expect(loadDiscoveryRoms).toHaveBeenCalledTimes(4);
    expect(findRow(wrapper, "home.discovery-hidden-gems")).toBeDefined();
    expect(findRow(wrapper, "home.discovery-random-hacks")).toBeUndefined();
    const toggle = wrapper.get('[data-test="game-discovery-toggle"]');
    expect(toggle.attributes("aria-pressed")).toBe("true");
    await toggle.trigger("click");
    expect(findRow(wrapper, "home.discovery-hidden-gems")).toBeUndefined();
    expect(loadDiscoveryRoms).toHaveBeenCalledTimes(4);
    wrapper.unmount();
  });

  it("cancels discovery on account change and ignores stale results", async () => {
    stubHomeFetches(true);
    storeAuth().setCurrentUser(userFixture({ id: 1 }));
    let resolveOld: (items: SimpleRom[]) => void = () => undefined;
    const old = new Promise<SimpleRom[]>((resolve) => {
      resolveOld = resolve;
    });
    loadDiscoveryRoms.mockImplementationOnce(() => old);
    const wrapper = mountHome();
    await flushPromises();
    const signal = loadDiscoveryRoms.mock.calls[0]![1] as AbortSignal;

    storeAuth().setCurrentUser(userFixture({ id: 2 }));
    expect(signal.aborted).toBe(true);
    resolveOld([rom(99)]);
    await flushPromises();
    expect(findRow(wrapper, "home.discovery-hidden-gems")).toBeUndefined();
    wrapper.unmount();
  });

  it("moves actual dashboard rows without changing visibility", async () => {
    stubHomeFetches(true);
    const wrapper = mountHome();
    await flushPromises();

    const headings = () => wrapper.findAll("section h2").map((h) => h.text());
    expect(headings()[0]).toContain("home.recently-added");
    await wrapper.get('[data-test="reorder"]').trigger("click");
    expect(headings()[0]).toBe("common.platforms");
    expect(headings()[1]).toContain("home.recently-added");
    expect(headings()).not.toContain("home.live-sessions");
    wrapper.unmount();
    localStorage.removeItem("settings.homeRowOrder");
  });

  it("fetches the filesystem hint once the library is confirmed empty", async () => {
    stubHomeFetches(false);

    const wrapper = mountHome();
    await flushPromises();

    expect(getLibraryInfo).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain("home.empty-headline");
  });

  it("paints neither the sections nor the empty library while a load is still quick", async () => {
    holdRowsLoading();
    vi.useFakeTimers();
    const wrapper = mountHome();
    await vi.advanceTimersByTimeAsync(SKELETON_DELAY_MS - 1);

    expect(findRow(wrapper, "home.recently-added")).toBeUndefined();
    expect(wrapper.text()).not.toContain("home.empty-headline");

    await vi.advanceTimersByTimeAsync(1);

    expect(findRow(wrapper, "home.recently-added")).toBeDefined();
  });

  it("renders the recommendations row with its per-card reason", async () => {
    stubHomeFetches(true);
    getRecommendedRoms.mockResolvedValue({
      data: [
        {
          rom: rom(7),
          score: 0.8,
          reasons: [{ facet: "franchise", value: "Metroid" }],
          seed_rom_id: 1,
          seed_rom_name: "Super Metroid",
        },
      ],
    });

    const wrapper = mountHome();
    await flushPromises();

    expect(getRecommendedRoms).toHaveBeenCalledTimes(1);
    const caption = wrapper.find(".rec-reason");
    expect(caption.text()).toBe("Super Metroid");
    expect(caption.attributes("title")).toBe(
      "recommendations.because-you-played:Super Metroid",
    );
    // The count arrives with the list, so the chip appears once it means
    // something.
    expect(
      findRow(wrapper, "recommendations.for-you")
        ?.find('[data-test="row-count"]')
        .text(),
    ).toBe("1");
  });

  it("hides the recommendations row when the feed comes back empty", async () => {
    stubHomeFetches(true);

    const wrapper = mountHome();
    await flushPromises();

    expect(wrapper.text()).not.toContain("recommendations.for-you");
  });

  it.each([
    ["home.continue-playing", RECENT_PLAYED_ROMS_LIMIT],
    ["recommendations.for-you", RECOMMENDED_ROMS_LIMIT],
    ["home.recently-added", RECENT_ROMS_LIMIT],
  ])("paints one skeleton per requested slot in %s", async (title, limit) => {
    const wrapper = await mountLoadingHome();

    const row = findRow(wrapper, title);

    expect(row?.findAll('[data-test="game-skeleton"]')).toHaveLength(limit);
  });

  it.each([
    "home.continue-playing",
    "recommendations.for-you",
    "home.recently-added",
    "common.platforms",
    "common.collections",
  ])("withholds %s's count until its list lands", async (title) => {
    const wrapper = await mountLoadingHome();

    // The list has not resolved, so the count is unknown: a 0 here would be a
    // number the row is about to replace.
    expect(
      findRow(wrapper, title)?.find('[data-test="row-count"]').text(),
    ).toBe("");
  });

  it("reserves the reason caption under every recommended placeholder", async () => {
    const wrapper = await mountLoadingHome();

    const units = findRow(wrapper, "recommendations.for-you")?.findAll(
      ".r-home__rec",
    );

    expect(units).toHaveLength(RECOMMENDED_ROMS_LIMIT);
    // Only the recommended cards carry a caption, so a placeholder that skips it
    // leaves the row shorter than the one replacing it.
    expect(
      units?.every((unit) => unit.find(".r-home__rec-caption").exists()),
    ).toBe(true);
  });

  it("keeps the home page usable when the feed request fails", async () => {
    stubHomeFetches(true);
    getRecommendedRoms.mockRejectedValue(new Error("index not built"));

    const wrapper = mountHome();
    await flushPromises();

    // An unbuilt index must not surface as an error or block the rest of
    // the dashboard from rendering.
    expect(wrapper.text()).not.toContain("recommendations.for-you");
    expect(wrapper.text()).not.toContain("home.empty-headline");
  });

  it("polls live sessions only while the tab is visible and streaming is on", async () => {
    stubHomeFetches(true);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    const streaming = useStreamingStore();
    const fetchJoinable = vi
      .spyOn(streaming, "fetchJoinableSessions")
      .mockResolvedValue(undefined);
    streaming.config.enabled = true;
    mountHome();
    await flushPromises();
    fetchJoinable.mockClear();

    vi.advanceTimersByTime(60_000);
    expect(fetchJoinable).not.toHaveBeenCalled();

    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await flushPromises();
    expect(fetchJoinable).toHaveBeenCalledTimes(1);

    streaming.config.enabled = false;
    await flushPromises();
    vi.advanceTimersByTime(60_000);
    expect(fetchJoinable).toHaveBeenCalledTimes(1);
  });

  it("shows the live row only while someone hosts a multiplayer session", async () => {
    stubHomeFetches(true);
    const streaming = useStreamingStore();
    const fetchJoinable = vi
      .spyOn(streaming, "fetchJoinableSessions")
      .mockResolvedValue(undefined);

    const wrapper = mountHome();
    await flushPromises();

    expect(fetchJoinable).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain("home.live-sessions");

    streaming.config.enabled = true;
    await flushPromises();
    expect(fetchJoinable).toHaveBeenCalledTimes(1);

    streaming.joinableSessions = [
      {
        container: "http://box:3010",
        label: null,
        platform: "ps2",
        rom_id: 7,
        rom_name: "Game",
        host_username: "ana",
        claimed_at: null,
        platform_id: 1,
        platform_display_name: "PlayStation 2",
        path_cover_small: null,
        path_cover_large: null,
        url_cover: null,
      } satisfies JoinableSession,
    ];
    await flushPromises();

    expect(wrapper.text()).toContain("home.live-sessions");
    expect(wrapper.findAll("[data-test='live']")).toHaveLength(1);

    streaming.joinableSessions = [];
    await flushPromises();
    expect(wrapper.text()).not.toContain("home.live-sessions");
    wrapper.unmount();
  });

  it("does not render the empty state before the initial loads settle", async () => {
    stubHomeFetches(false);

    const wrapper = mountHome();

    expect(wrapper.text()).not.toContain("home.empty-headline");

    await flushPromises();

    expect(wrapper.text()).toContain("home.empty-headline");
  });
});
