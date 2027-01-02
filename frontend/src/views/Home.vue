<script setup lang="ts">
// Home dashboard, composed of primitives + feature components. Each
// section is a CardRow with its own tile type in the default slot.
//
// Gamepad / keyboard arrow navigation: the root is registered with
// `useGridNav`, which treats each CardRow track as a row and its children
// as cells. When the input modality flips to `"pad"` (gamepad detected
// or pressed) we autofocus the first cell so the synthetic keys
// dispatched by `useGamepad` have somewhere to go.
import { storeToRefs } from "pinia";
import { computed, onMounted, provide, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type {
  RecommendedRomSchema,
  SetupLibraryResponse,
} from "@/__generated__";
import CollectionTile from "@/components/Collections/CollectionTile.vue";
import { GameCard, GameCardSkeleton } from "@/components/GameCard";
import ChallengeLauncher from "@/components/Home/Challenges/ChallengeLauncher.vue";
import HomeCinema from "@/components/Home/HomeCinema.vue";
import HomeRowOrder from "@/components/Home/HomeRowOrder.vue";
import HomeTvSpotlight from "@/components/Home/HomeTvSpotlight.vue";
import TournamentLauncher from "@/components/Home/Tournament/TournamentLauncher.vue";
import WidgetBar from "@/components/Home/Widgets/WidgetBar.vue";
import {
  DISCOVERY_ROWS,
  loadDiscoveryRoms,
  type DiscoveryKind,
} from "@/components/Home/gameDiscovery";
import {
  pickTvSpotlight,
  TV_ROW_ORDER,
  type HomeLayout,
} from "@/components/Home/homeLayout";
import { orderHomeRows } from "@/components/Home/homeRowOrder";
import PlatformTile from "@/components/Platforms/PlatformTile.vue";
import CardRow from "@/components/shared/CardRow.vue";
import RecommendationReason from "@/components/shared/RecommendationReason.vue";
import { useBreakpoint } from "@/composables/useBreakpoint";
import { useGridNav } from "@/composables/useGridNav";
import { useLoadingPhase } from "@/composables/useLoadingPhase";
import { useUISettings } from "@/composables/useUISettings";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { useVisiblePoll } from "@/composables/useVisiblePoll";
import {
  isRomUserForAccount,
  useWantToPlay,
  WANT_TO_PLAY_KEY,
} from "@/composables/useWantToPlay";
import LiveSessionCard from "@/islands/streaming/components/LiveSessionCard.vue";
import { useStreamingStore } from "@/islands/streaming/store";
import { RButton, RChip, RDivider, RIcon, RSkeletonBlock } from "@/lib";
import { ROUTES } from "@/plugins/router";
import romApi, {
  RECENT_PLAYED_ROMS_LIMIT,
  RECENT_ROMS_LIMIT,
  RECOMMENDED_ROMS_LIMIT,
} from "@/services/api/rom";
import setupApi from "@/services/api/setup";
import storeAuth from "@/stores/auth";
import storeCollections from "@/stores/collections";
import storePlatforms from "@/stores/platforms";
import storeRoms, { type SimpleRom } from "@/stores/roms";
import { formatRelativeDate } from "@/utils";
import { collectionCoverList } from "@/utils/collectionCovers";
import { FOCUSABLE_SELECTOR } from "@/utils/spatialNav";

const { t } = useI18n();

const authStore = storeAuth();
const romsStore = storeRoms();
const platformsStore = storePlatforms();
const collectionsStore = storeCollections();
const {
  showHomeWidgets,
  showRecentRoms,
  showContinuePlaying,
  continuePlayingDays,
  showSavePoint,
  showRecommendations,
  showPlatforms,
  showCollections,
  showSmartCollections,
  showVirtualCollections,
  virtualCollectionType,
} = useUISettings();

const { recentRoms, continuePlayingRoms } = storeToRefs(romsStore);
const { filledPlatforms, fetchingPlatforms } = storeToRefs(platformsStore);
const {
  allCollections,
  smartCollections,
  virtualCollections,
  favoriteCollection,
  fetchingCollections,
  fetchingSmartCollections,
  fetchingVirtualCollections,
} = storeToRefs(collectionsStore);

const SMART_PREVIEW_SIZE = 8;
const WEEKEND_COLLECTION = "Beat it in a weekend";
const previewNames = [
  "Finish what you started",
  "Couch co-op tonight",
  WEEKEND_COLLECTION,
];
const smartPreviewCollections = computed(() =>
  showSmartCollections.value
    ? previewNames.flatMap((name) =>
        smartCollections.value
          .filter((collection) => collection.name === name)
          .slice(0, 1),
      )
    : [],
);
const smartPreviewRoms = ref<Record<number, SimpleRom[]>>({});
const showGameDiscovery = useUserLocalStorage(
  "settings.showGameDiscovery",
  true,
);
const discoveryRoms = ref<Partial<Record<DiscoveryKind, SimpleRom[]>>>({});
const discoveryByRow = new Map<string, (typeof DISCOVERY_ROWS)[number]>(
  DISCOVERY_ROWS.map((row) => [row.id, row]),
);

const savedRowOrder = useUserLocalStorage<string[]>(
  "settings.homeRowOrder",
  [],
);
const dashboardRows = computed(() => [
  { id: "widgets", label: t("settings.home-widgets") },
  { id: "live", label: t("home.live-sessions") },
  { id: "continue", label: t("home.continue-playing") },
  { id: "save-point", label: t("home.save-point") },
  { id: "recommended", label: t("recommendations.for-you") },
  { id: "recent", label: t("home.recently-added") },
  ...(showGameDiscovery.value
    ? DISCOVERY_ROWS.map((row) => ({ id: row.id, label: t(row.label) }))
    : []),
  { id: "platforms", label: t("common.platforms") },
  { id: "collections", label: t("common.collections") },
  { id: "smart-collections", label: t("common.smart-collections") },
  ...smartPreviewCollections.value.map((collection) => ({
    id: `preview:${collection.id}`,
    label: collection.name,
  })),
  { id: "virtual-collections", label: t("common.virtual-collections") },
]);
const homeLayout = ref<HomeLayout>("classic");
const isTv = computed(() => homeLayout.value === "tv");
const orderedRows = computed(() =>
  orderHomeRows(
    isTv.value ? TV_ROW_ORDER : savedRowOrder.value,
    dashboardRows.value,
  ),
);
const previewByRow = computed(
  () =>
    new Map(
      smartPreviewCollections.value.map((collection) => [
        `preview:${collection.id}`,
        collection,
      ]),
    ),
);

watch(
  smartPreviewCollections,
  async (collections, _previous, onCleanup) => {
    const request = new AbortController();
    onCleanup(() => request.abort());
    smartPreviewRoms.value = {};

    await Promise.all(
      collections.map(async (collection) => {
        const params = {
          smartCollectionId: collection.id,
          filterPlayables: true,
          filterMissing: false,
          groupByMetaId: true,
          limit: SMART_PREVIEW_SIZE,
          orderBy: "name",
          withCharIndex: false,
          withRomIdIndex: false,
          withTotal: collection.name === WEEKEND_COLLECTION,
          signal: request.signal,
        };
        try {
          const { data } = await romApi.getRoms(params);
          let items = data.items;
          const total = data.total ?? 0;
          if (
            collection.name === WEEKEND_COLLECTION &&
            total > SMART_PREVIEW_SIZE
          ) {
            const day = Math.floor(Date.now() / 86_400_000);
            const pages = Math.ceil(total / SMART_PREVIEW_SIZE);
            const offset = (day % pages) * SMART_PREVIEW_SIZE;
            if (offset > 0) {
              const rotated = await romApi.getRoms({
                ...params,
                offset,
                withTotal: false,
              });
              if (rotated.data.items.length) items = rotated.data.items;
            }
          }
          if (!request.signal.aborted) {
            smartPreviewRoms.value[collection.id] = items;
          }
        } catch {
          // The full collection remains available from its tile below.
        }
      }),
    );
  },
  { immediate: true },
);

// rommking: favourites first in Continue playing (stable otherwise), a
// "played … ago" line under each, and a "new this week" count on Recently
// added.
const DAY_MS = 24 * 60 * 60 * 1000;
// Played within the user's cutoff (30 days unless they changed it).
function playedRecently(rom: { rom_user?: { last_played?: string | null } }) {
  const at = rom.rom_user?.last_played;
  if (!at) return false;
  const days = Number(continuePlayingDays.value) || 30;
  return Date.now() - new Date(at).getTime() < days * DAY_MS;
}
// rommking: older games you started and haven't finished, like Plex's
// Rediscover, so they aren't forgotten once they leave Continue playing.
const DONE_STATUSES = new Set([
  "finished",
  "completed_100",
  "retired",
  "never_playing",
]);
const SAVE_POINT_LIMIT = 20;
const savePointRoms = computed(() =>
  continuePlayingRoms.value
    .filter(
      (rom) =>
        rom.rom_user?.last_played &&
        !playedRecently(rom) &&
        !DONE_STATUSES.has(rom.rom_user?.status ?? ""),
    )
    .slice(0, SAVE_POINT_LIMIT),
);
const continueSorted = computed(() => {
  const list = continuePlayingRoms.value.filter(playedRecently);
  return list.sort(
    (a, b) =>
      Number(collectionsStore.isFavorite(b)) -
      Number(collectionsStore.isFavorite(a)),
  );
});
function playedAgo(rom: { rom_user?: { last_played?: string | null } }) {
  const at = rom.rom_user?.last_played;
  return at ? `Played ${formatRelativeDate(at)}` : "";
}
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const newThisWeek = computed(
  () =>
    recentRoms.value.filter(
      (r) => Date.now() - new Date(r.created_at).getTime() < WEEK_MS,
    ).length,
);
const recentTitle = computed(() =>
  newThisWeek.value > 0
    ? `${t("home.recently-added")} · ${newThisWeek.value} new this week`
    : t("home.recently-added"),
);

const fetchingRecent = ref(false);
const fetchingContinue = ref(false);

// Ranked server-side from the similarity index plus this user's play history,
// so the row is fetched here rather than derived from the store's rails.
const recommendedRoms = ref<RecommendedRomSchema[]>([]);
provide(
  WANT_TO_PLAY_KEY,
  useWantToPlay((romId, userId, wishlist, saved) => {
    const localRoms = [
      ...recommendedRoms.value.map((item) => item.rom),
      ...Object.values(smartPreviewRoms.value).flat(),
      ...Object.values(discoveryRoms.value).flat(),
    ];
    for (const rom of localRoms) {
      if (rom.id === romId && isRomUserForAccount(rom.rom_user, userId)) {
        if (saved && rom.rom_user.id === -1) rom.rom_user = saved;
        else rom.rom_user.wishlist = wishlist;
      }
    }
  }),
);
const fetchingRecommendations = ref(false);

const isHandheld = computed(() => homeLayout.value === "handheld");
const { xs, mdAndUp } = useBreakpoint();
const homeCardSize = computed(() =>
  isTv.value
    ? mdAndUp.value
      ? "xl"
      : xs.value
        ? "md"
        : "lg"
    : isHandheld.value
      ? "sm"
      : "md",
);
const cinemaRoms = computed(() => {
  const candidates = [
    ...(showContinuePlaying.value ? continueSorted.value : []),
    ...(showRecommendations.value
      ? recommendedRoms.value.map((item) => item.rom)
      : []),
    ...(showRecentRoms.value ? recentRoms.value : []),
  ];
  const unique = new Map<number, SimpleRom>();
  for (const rom of candidates) {
    if (!unique.has(rom.id)) unique.set(rom.id, rom);
  }
  return Array.from(unique.values()).slice(0, 15);
});

const tvFeatured = computed(() =>
  pickTvSpotlight(
    showContinuePlaying.value ? continueSorted.value : [],
    cinemaRoms.value,
  ),
);

async function loadRecommendations() {
  fetchingRecommendations.value = true;
  try {
    const { data } = await romApi.getRecommendedRoms();
    recommendedRoms.value = data;
  } catch {
    // An unbuilt index, or a library too small to relate anything, is a normal
    // state rather than an error: the row stays hidden.
    recommendedRoms.value = [];
  } finally {
    fetchingRecommendations.value = false;
  }
}

/** A row's count, or `undefined` while its list is in flight so the chip does
 *  not read 0 and then jump to the real number. */
function knownCount(
  fetching: boolean,
  list: readonly unknown[],
): number | undefined {
  return fetching && !list.length ? undefined : list.length;
}

// Multiplayer sessions other users are hosting right now. Nothing pushes a
// session start, so the list is polled while the page is open. Only the
// leading fetch forces past the store's freshness window; later ticks defer
// to it so a fetch another surface already made in that window is reused
// instead of duplicated. Hidden entirely when empty.
const streamingStore = useStreamingStore();
const { joinableSessions, isEnabled: streamingEnabled } =
  storeToRefs(streamingStore);
const liveSessions = computed(() =>
  joinableSessions.value.filter((s) => s.rom_id != null),
);
const LIVE_SESSIONS_POLL_MS = 30_000;

function refreshLiveSessions(force = false): void {
  if (!streamingEnabled.value) return;
  void streamingStore.fetchJoinableSessions(force);
}

// Each tick costs a Redis scan plus a ROM lookup per session, which a
// backgrounded tab would spend on a row nobody sees.
const liveSessionsPoll = useVisiblePoll(
  () => refreshLiveSessions(),
  LIVE_SESSIONS_POLL_MS,
  { immediate: false },
);

watch(
  streamingEnabled,
  (enabled) => {
    if (!enabled) {
      liveSessionsPoll.pause();
      return;
    }
    refreshLiveSessions(true);
    liveSessionsPoll.resume();
  },
  { immediate: true },
);

const gridRoot = ref<HTMLElement | null>(null);
useGridNav(gridRoot, {
  rowSelector:
    ".card-row__track, .r-home-cinema__nav, .r-home-empty__choices, .r-home-tv__actions",
  initialFocusSelector:
    "[data-focus-key^='rom-'], [data-focus-key='home-cinema-featured']",
  getCells: (row) =>
    row.classList.contains("r-home-cinema__toolbar")
      ? Array.from(row.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
      : Array.from(row.children).filter(
          (cell): cell is HTMLElement => cell instanceof HTMLElement,
        ),
});

// Flips once every initial request has settled: before a fetch starts, an
// empty store can't tell an empty library from one that hasn't loaded yet.
const initialLoadDone = ref(false);

onMounted(async () => {
  const initialLoads: Promise<unknown>[] = [];

  if (platformsStore.allPlatforms.length === 0) {
    initialLoads.push(platformsStore.fetchPlatforms());
  }
  if (collectionsStore.allCollections.length === 0) {
    initialLoads.push(collectionsStore.fetchCollections());
  }
  if (showSmartCollections.value && smartCollections.value.length === 0) {
    initialLoads.push(collectionsStore.fetchSmartCollections());
  }
  if (showVirtualCollections.value && virtualCollections.value.length === 0) {
    initialLoads.push(
      collectionsStore.fetchVirtualCollections(virtualCollectionType.value),
    );
  }
  if (recentRoms.value.length === 0) {
    fetchingRecent.value = true;
    initialLoads.push(
      romsStore.fetchRecentRoms().finally(() => (fetchingRecent.value = false)),
    );
  }
  if (continuePlayingRoms.value.length === 0) {
    fetchingContinue.value = true;
    initialLoads.push(
      romsStore
        .fetchContinuePlayingRoms()
        .finally(() => (fetchingContinue.value = false)),
    );
  }
  // Not an emptiness signal, so the empty-library decision doesn't wait on it.
  if (showRecommendations.value) {
    void loadRecommendations();
  }

  await Promise.allSettled(initialLoads);
  initialLoadDone.value = true;
});

const hasContent = computed(
  () =>
    recentRoms.value.length > 0 ||
    continuePlayingRoms.value.length > 0 ||
    filledPlatforms.value.length > 0 ||
    allCollections.value.length > 0 ||
    (showSmartCollections.value && smartCollections.value.length > 0) ||
    (showVirtualCollections.value && virtualCollections.value.length > 0),
);

watch(
  [showGameDiscovery, () => authStore.user?.id, hasContent],
  async ([enabled, userId, populated], _previous, onCleanup) => {
    discoveryRoms.value = {};
    if (!enabled || userId === undefined || !populated) return;

    const request = new AbortController();
    onCleanup(() => request.abort());
    await Promise.allSettled(
      DISCOVERY_ROWS.map(async ({ id }) => {
        const roms = await loadDiscoveryRoms(id, request.signal);
        if (!request.signal.aborted) discoveryRoms.value[id] = roms;
      }),
    );
  },
  { immediate: true, flush: "sync" },
);

// A store fetch already in flight elsewhere (AppLayout) resolves a second
// caller at once, so its flag has to hold off the empty library too.
const storesFetching = computed(
  () =>
    fetchingPlatforms.value ||
    fetchingCollections.value ||
    fetchingSmartCollections.value ||
    fetchingVirtualCollections.value,
);

// The first list to land with items settles on the sections; the empty
// library waits until every load has come back empty.
const phase = useLoadingPhase(
  () => (!initialLoadDone.value || storesFetching.value) && !hasContent.value,
  () => !hasContent.value,
);

// Filesystem snapshot for the empty state. Shows the user what RomM
// can already see on disk so the "run a scan" CTA isn't a leap of
// faith. Fetched lazily the first time the empty state appears; the
// endpoint requires PLATFORMS_READ scope so we fail silently for
// users without it (the chips just stay hidden).
const libraryInfo = ref<SetupLibraryResponse | null>(null);
const fetchingLibraryInfo = ref(false);

const detectedPlatformCount = computed(
  () => libraryInfo.value?.existing_platforms.length ?? 0,
);
const detectedGameCount = computed(() =>
  (libraryInfo.value?.existing_platforms ?? []).reduce(
    (sum, p) => sum + p.rom_count,
    0,
  ),
);

async function loadLibraryInfo() {
  if (libraryInfo.value || fetchingLibraryInfo.value) return;
  fetchingLibraryInfo.value = true;
  try {
    const { data } = await setupApi.getLibraryInfo();
    libraryInfo.value = data;
  } catch {
    // Endpoint is permission-gated; non-admins fall through silently
    // and the chips just stay hidden.
  } finally {
    fetchingLibraryInfo.value = false;
  }
}

watch(phase, (value) => {
  if (value === "empty") void loadLibraryInfo();
});

// Favorite ROMs, derived from the Favorites collection's rom_ids.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- false positive: used in <template>; @typescript-eslint+projectService doesn't see Vue templates
const favoriteRoms = computed<SimpleRom[]>(() => {
  const favIds = favoriteCollection.value?.rom_ids ?? [];
  if (!favIds.length) return [];
  const pool = new Map<number, SimpleRom>();
  for (const r of recentRoms.value) pool.set(r.id, r);
  for (const r of continuePlayingRoms.value) pool.set(r.id, r);
  const out: SimpleRom[] = [];
  for (const id of favIds) {
    const hit = pool.get(id);
    if (hit) out.push(hit);
  }
  return out;
});
</script>

<template>
  <div class="r-home" :class="`r-home--${homeLayout}`">
    <div ref="gridRoot" class="r-home__sections">
      <!-- Empty library state, shown when nothing has been ingested
           yet. Hides every section underneath so the user lands on a
           decision (upload vs scan), not on a row of skeletons. -->
      <section v-if="phase === 'empty'" class="r-home-empty r-asset-fade">
        <div class="r-home-empty__hero">
          <RIcon
            icon="mdi-controller-classic-outline"
            size="72"
            class="r-home-empty__hero-icon"
          />
          <h2 class="r-home-empty__title">
            {{ t("home.empty-headline") }}
          </h2>
          <p class="r-home-empty__hint">{{ t("home.empty-hint") }}</p>

          <!-- Filesystem snapshot, only rendered once /setup/library
               has resolved. Mirrors the chip pair from setup wizard
               step 1 so the user sees the same "RomM detected this on
               disk" telemetry from both entry points. -->
          <div
            v-if="libraryInfo && detectedPlatformCount + detectedGameCount > 0"
            class="r-home-empty__detected r-asset-fade"
          >
            <RChip
              size="small"
              variant="translucent"
              color="primary"
              prepend-icon="mdi-gamepad-variant-outline"
            >
              {{
                t(
                  "home.empty-detected-platforms",
                  { count: detectedPlatformCount },
                  detectedPlatformCount,
                )
              }}
            </RChip>
            <RChip size="small" variant="translucent" prepend-icon="mdi-disc">
              {{
                t(
                  "home.empty-detected-games",
                  { count: detectedGameCount },
                  detectedGameCount,
                )
              }}
            </RChip>
          </div>
        </div>

        <div class="r-home-empty__choices">
          <router-link
            :to="{ name: ROUTES.UPLOAD }"
            class="r-home-empty__choice"
          >
            <div class="r-home-empty__choice-icon">
              <RIcon icon="mdi-cloud-upload-outline" size="40" />
            </div>
            <h3 class="r-home-empty__choice-title">
              {{ t("home.empty-upload-title") }}
            </h3>
            <p class="r-home-empty__choice-desc">
              {{ t("home.empty-upload-desc") }}
            </p>
            <span class="r-home-empty__choice-cta">
              {{ t("home.empty-upload-cta") }}
              <RIcon icon="mdi-arrow-right" size="16" />
            </span>
          </router-link>

          <RDivider vertical class="r-home-empty__divider" />

          <router-link :to="{ name: ROUTES.SCAN }" class="r-home-empty__choice">
            <div class="r-home-empty__choice-icon">
              <RIcon icon="mdi-folder-search-outline" size="40" />
            </div>
            <h3 class="r-home-empty__choice-title">
              {{ t("home.empty-scan-title") }}
            </h3>
            <p class="r-home-empty__choice-desc">
              {{ t("home.empty-scan-desc") }}
            </p>
            <span class="r-home-empty__choice-cta">
              {{ t("home.empty-scan-cta") }}
              <RIcon icon="mdi-arrow-right" size="16" />
            </span>
          </router-link>
        </div>
      </section>

      <template v-else-if="phase !== 'idle'">
        <!-- Widget bar: random pick, library snapshot, future RA widgets.
             Hidden when the master toggle is off; the bar itself also
             drops out when every individual widget is disabled. -->
        <HomeCinema
          v-if="cinemaRoms.length"
          :roms="cinemaRoms"
          :continue-roms="continueSorted"
          :continue-loading="fetchingContinue"
          @layout="homeLayout = $event"
        />
        <HomeTvSpotlight v-if="isTv && tvFeatured" :rom="tvFeatured" />
        <HomeRowOrder
          v-if="!isTv"
          v-model="savedRowOrder"
          :rows="dashboardRows"
        >
          <ChallengeLauncher />
          <TournamentLauncher />
          <template #options>
            <RButton
              variant="outlined"
              :color="showGameDiscovery ? 'primary' : undefined"
              :aria-pressed="showGameDiscovery"
              data-test="game-discovery-toggle"
              :prepend-icon="
                showGameDiscovery
                  ? 'mdi-check-circle-outline'
                  : 'mdi-circle-outline'
              "
              @click="showGameDiscovery = !showGameDiscovery"
            >
              {{ t("home.discovery-toggle") }}
            </RButton>
          </template>
        </HomeRowOrder>
        <template v-for="row in orderedRows" :key="row.id">
          <template v-if="row.id === 'widgets'">
            <WidgetBar v-if="showHomeWidgets" />
          </template>
          <template v-else-if="row.id === 'live'">
            <!-- Live now: multiplayer streams open to a second player -->
            <CardRow
              v-if="liveSessions.length"
              :title="t('home.live-sessions')"
              :count="liveSessions.length"
            >
              <template #icon>
                <RIcon icon="mdi-access-point" size="20" />
              </template>
              <LiveSessionCard
                v-for="(session, i) in liveSessions"
                :key="`live-${session.container}`"
                class="r-card-fade"
                :style="{ '--card-fade-i': i }"
                :session="session"
              />
            </CardRow>
          </template>
          <template v-else-if="row.id === 'continue'">
            <!-- Continue playing -->
            <CardRow
              v-if="
                showContinuePlaying &&
                (continueSorted.length || fetchingContinue)
              "
              :title="t('home.continue-playing')"
              :count="knownCount(fetchingContinue, continueSorted)"
            >
              <template #icon>
                <RIcon icon="mdi-play" size="20" />
              </template>
              <template v-if="fetchingContinue && !continueSorted.length">
                <GameCardSkeleton
                  v-for="n in RECENT_PLAYED_ROMS_LIMIT"
                  :key="`cs-${n}`"
                  :size="homeCardSize"
                />
              </template>
              <template v-else>
                <div
                  v-for="(rom, i) in continueSorted"
                  :key="`cont-${rom.id}`"
                  class="r-home__rec"
                >
                  <GameCard
                    :size="homeCardSize"
                    class="r-card-fade"
                    :style="{ '--card-fade-i': i }"
                    :rom="rom"
                    :cover-src="rom.screenshot_path"
                    cover-pip
                    offer-resume
                  />
                  <span v-if="playedAgo(rom)" class="r-home__played">
                    <RIcon
                      v-if="collectionsStore.isFavorite(rom)"
                      icon="mdi-heart"
                      size="11"
                      aria-label="Favourite"
                    />
                    {{ playedAgo(rom) }}
                  </span>
                </div>
              </template>
            </CardRow>
          </template>
          <template v-else-if="row.id === 'save-point'">
            <!-- rommking: Back to the save point (older, unfinished games) -->
            <CardRow
              v-if="showSavePoint && savePointRoms.length"
              :title="t('home.save-point')"
              :count="savePointRoms.length"
            >
              <template #icon>
                <RIcon icon="mdi-content-save-move-outline" size="20" />
              </template>
              <div
                v-for="(rom, i) in savePointRoms"
                :key="`save-${rom.id}`"
                class="r-home__rec"
              >
                <GameCard
                  :size="homeCardSize"
                  class="r-card-fade"
                  :style="{ '--card-fade-i': i }"
                  :rom="rom"
                  :cover-src="rom.screenshot_path"
                  cover-pip
                  offer-resume
                />
                <span v-if="playedAgo(rom)" class="r-home__played">
                  {{ playedAgo(rom) }}
                </span>
              </div>
            </CardRow>
          </template>
          <template v-else-if="row.id === 'recommended'">
            <!-- Recommended for you -->
            <CardRow
              v-if="
                showRecommendations &&
                (recommendedRoms.length || fetchingRecommendations)
              "
              :title="t('recommendations.for-you')"
              :count="knownCount(fetchingRecommendations, recommendedRoms)"
            >
              <template #icon>
                <RIcon icon="mdi-lightbulb-on-outline" size="20" />
              </template>
              <template
                v-if="fetchingRecommendations && !recommendedRoms.length"
              >
                <div
                  v-for="n in RECOMMENDED_ROMS_LIMIT"
                  :key="`fys-${n}`"
                  class="r-home__rec"
                >
                  <GameCardSkeleton :size="homeCardSize" />
                  <span class="r-home__rec-caption">
                    <RSkeletonBlock width="60%" :height="10" />
                  </span>
                </div>
              </template>
              <template v-else>
                <div
                  v-for="(item, i) in recommendedRoms"
                  :key="`fy-${item.rom.id}`"
                  class="r-home__rec"
                >
                  <GameCard
                    :size="homeCardSize"
                    class="r-card-fade"
                    :style="{ '--card-fade-i': i }"
                    :rom="item.rom"
                  />
                  <RecommendationReason
                    :reasons="item.reasons"
                    :seed-rom-name="item.seed_rom_name"
                  />
                </div>
              </template>
            </CardRow>
          </template>
          <template v-else-if="row.id === 'recent'">
            <!-- Recently added -->
            <CardRow
              v-if="showRecentRoms"
              :title="recentTitle"
              :count="knownCount(fetchingRecent, recentRoms)"
            >
              <template #icon>
                <RIcon icon="mdi-shimmer" size="20" />
              </template>
              <template v-if="fetchingRecent && !recentRoms.length">
                <GameCardSkeleton
                  v-for="n in RECENT_ROMS_LIMIT"
                  :key="`rs-${n}`"
                  :size="homeCardSize"
                />
              </template>
              <div v-else-if="!recentRoms.length" class="r-home__empty">
                {{ t("home.no-games-yet") }}
              </div>
              <template v-else>
                <GameCard
                  v-for="(rom, i) in recentRoms"
                  :key="`rec-${rom.id}`"
                  :size="homeCardSize"
                  class="r-card-fade"
                  :style="{ '--card-fade-i': i }"
                  :rom="rom"
                />
              </template>
            </CardRow>
          </template>
          <template v-else-if="discoveryByRow.has(row.id)">
            <template
              v-for="discovery in [discoveryByRow.get(row.id)]"
              :key="discovery?.id ?? row.id"
            >
              <CardRow
                v-if="discovery && discoveryRoms[discovery.id]?.length"
                :title="row.label"
                :count="discoveryRoms[discovery.id]?.length"
              >
                <template #icon>
                  <RIcon :icon="discovery.icon" size="20" />
                </template>
                <GameCard
                  v-for="(rom, i) in discoveryRoms[discovery.id]"
                  :key="rom.id"
                  :size="homeCardSize"
                  class="r-card-fade"
                  :style="{ '--card-fade-i': i }"
                  :rom="rom"
                />
              </CardRow>
            </template>
          </template>
          <template v-else-if="row.id === 'platforms'">
            <!-- Platforms -->
            <CardRow
              v-if="showPlatforms"
              :title="t('common.platforms')"
              :count="knownCount(fetchingPlatforms, filledPlatforms)"
              gap="16px"
            >
              <template #icon>
                <RIcon icon="mdi-controller" size="20" />
              </template>
              <template v-if="fetchingPlatforms && !filledPlatforms.length">
                <RSkeletonBlock
                  v-for="n in 8"
                  :key="`ps-${n}`"
                  width="150px"
                  height="140px"
                  rounded="card"
                />
              </template>
              <PlatformTile
                v-for="(p, i) in filledPlatforms"
                v-else
                :id="p.id"
                :key="`plat-${p.id}`"
                class="r-card-fade"
                :style="{ '--card-fade-i': i }"
                :slug="p.slug"
                :fs-slug="p.fs_slug"
                :display-name="p.display_name"
                :rom-count="p.rom_count"
                variant="row"
              />
            </CardRow>
          </template>
          <template v-else-if="row.id === 'collections'">
            <!-- Collections -->
            <CardRow
              v-if="
                showCollections &&
                (allCollections.length || fetchingCollections)
              "
              :title="t('common.collections')"
              :count="knownCount(fetchingCollections, allCollections)"
              gap="16px"
            >
              <template #icon>
                <RIcon icon="mdi-bookmark-outline" size="20" />
              </template>
              <CollectionTile
                v-for="(c, i) in allCollections"
                :id="c.id"
                :key="`coll-${c.id}`"
                class="r-card-fade"
                :style="{ '--card-fade-i': i }"
                :to="`/collection/${c.id}`"
                :name="c.name"
                :rom-count="c.rom_count"
                :covers="collectionCoverList(c)"
                :is-public="c.is_public ?? false"
                variant="row"
              />
            </CardRow>
          </template>
          <template v-else-if="previewByRow.has(row.id)">
            <template
              v-for="collection in [previewByRow.get(row.id)]"
              :key="collection?.id ?? row.id"
            >
              <CardRow
                v-if="collection && smartPreviewRoms[collection.id]?.length"
                :title="collection.name"
                :count="smartPreviewRoms[collection.id]?.length"
              >
                <template #icon>
                  <RIcon icon="mdi-flash" size="20" />
                </template>
                <template #title>
                  <RouterLink :to="`/collection/smart/${collection.id}`">
                    {{ collection.name }}
                    <RIcon icon="mdi-chevron-right" size="16" />
                  </RouterLink>
                </template>
                <GameCard
                  v-for="rom in smartPreviewRoms[collection.id]"
                  :key="rom.id"
                  :size="homeCardSize"
                  :rom="rom"
                />
              </CardRow>
            </template>
          </template>
          <template v-else-if="row.id === 'smart-collections'">
            <!-- Smart collections -->
            <CardRow
              v-if="
                showSmartCollections &&
                (smartCollections.length || fetchingSmartCollections)
              "
              :title="t('common.smart-collections')"
              :count="knownCount(fetchingSmartCollections, smartCollections)"
              gap="16px"
            >
              <template #icon>
                <RIcon icon="mdi-flash" size="20" />
              </template>
              <CollectionTile
                v-for="(c, i) in smartCollections"
                :id="c.id"
                :key="`smart-${c.id}`"
                class="r-card-fade"
                :style="{ '--card-fade-i': i }"
                :to="`/collection/smart/${c.id}`"
                :name="c.name"
                :rom-count="c.rom_count"
                :covers="collectionCoverList(c)"
                kind="smart"
                :is-public="c.is_public ?? false"
                variant="row"
              />
            </CardRow>
          </template>
          <template v-else-if="row.id === 'virtual-collections'">
            <!-- Virtual (autogenerated) collections -->
            <CardRow
              v-if="
                showVirtualCollections &&
                (virtualCollections.length || fetchingVirtualCollections)
              "
              :title="t('common.virtual-collections')"
              :count="
                knownCount(fetchingVirtualCollections, virtualCollections)
              "
              gap="16px"
            >
              <template #icon>
                <RIcon icon="mdi-bookmark-box" size="20" />
              </template>
              <CollectionTile
                v-for="(c, i) in virtualCollections"
                :id="c.id"
                :key="`virtual-${c.id}`"
                class="r-card-fade"
                :style="{ '--card-fade-i': i }"
                :to="`/collection/virtual/${c.id}`"
                :name="c.name"
                :rom-count="c.rom_count"
                :covers="collectionCoverList(c)"
                kind="virtual"
                variant="row"
              />
            </CardRow>
          </template>
        </template>
      </template>
    </div>
  </div>
</template>

<style scoped>
.r-home {
  padding-top: calc(var(--r-page-head-band-offset, 0px) + var(--r-space-8));
  padding-bottom: 48px;
}
html[data-bp~="xs"] .r-home {
  padding-top: calc(var(--r-page-head-band-offset, 0px) + var(--r-space-4));
}

.r-home--handheld {
  --r-row-pad: var(--r-space-4);
}

.r-home--handheld :deep(.card-row) {
  margin-bottom: var(--r-space-2);
}

.r-home--handheld :deep(.card-row__track) {
  padding-top: var(--r-space-2);
  padding-bottom: var(--r-space-3);
}

.r-home--tv :deep(.card-row__title) {
  font-size: var(--r-font-size-xl);
}

.r-home--tv :deep(.r-gc__label) {
  font-size: var(--r-font-size-md);
  font-weight: var(--r-font-weight-semibold);
  white-space: normal;
  overflow-wrap: anywhere;
}

.r-home--tv :deep(.r-gc:focus-visible .r-gc__art) {
  outline: 3px solid var(--r-color-brand-primary);
  outline-offset: 2px;
}

html[data-bp~="md-and-up"] .r-home--tv :deep(.card-row) {
  margin-bottom: var(--r-space-8);
}

.r-home__sections {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.r-home__empty {
  color: var(--r-color-fg-faint);
  font-size: 13px;
  padding: 24px var(--r-row-pad);
}

/* Stacks the cover over its reason caption. The card sets its own width, so
   the column tracks it rather than widening the row's scroll track. */
.r-home__rec {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
}

/* Only the recommended placeholders carry a caption, so only they reserve it
   (RecommendationReason's 10.5px line box at the app's 1.4 line-height). */
.r-home__played {
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  overflow: hidden;
  color: var(--r-color-fg-secondary);
  font-size: 11px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.r-home__rec-caption {
  height: 15px;
  display: flex;
  align-items: center;
}

/* ── Empty library state ─────────────────────────────────────────
   Two-step layout: hero (icon + headline + hint) on top, then a
   two-pane "how do you want to add games" panel split by a vertical
   divider. Each pane is a router-link so the whole panel is the hit
   target (no nested buttons). */
.r-home-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--r-space-8);
  padding: var(--r-space-10) var(--r-space-6);
  min-height: 60vh;
  justify-content: center;
}

.r-home-empty__hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--r-space-3);
  text-align: center;
  max-width: 560px;
}

.r-home-empty__hero-icon {
  color: var(--r-color-brand-primary);
  filter: drop-shadow(
    0 0 24px color-mix(in srgb, var(--r-color-brand-primary) 35%, transparent)
  );
  margin-bottom: var(--r-space-1);
}

.r-home-empty__title {
  margin: 0;
  font-size: var(--r-font-size-2xl);
  font-weight: var(--r-font-weight-bold);
  color: var(--r-color-fg);
  letter-spacing: -0.01em;
}

.r-home-empty__hint {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-md);
  line-height: var(--r-line-height-relaxed);
}

.r-home-empty__detected {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--r-space-2);
  margin-top: var(--r-space-2);
}

.r-home-empty__choices {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: stretch;
  width: 100%;
  max-width: 880px;
  gap: var(--r-space-6);
  background: var(--r-color-bg-elevated);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  padding: var(--r-space-6);
}

html[data-bp~="sm-and-down"] .r-home-empty__choices {
  grid-template-columns: minmax(0, 1fr);
  gap: var(--r-space-4);
}
html[data-bp~="sm-and-down"] .r-home-empty__divider {
  display: none;
}

.r-home-empty__divider {
  align-self: stretch;
}

/* Each choice is a router-link rendered as a card. The "feel" is
   close to a primary CTA: brand-tinted halo on hover, the trailing
   chevron in the CTA line nudges right so the click target reads
   actionable without needing a separate <RButton>. */
.r-home-empty__choice {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--r-space-3);
  padding: var(--r-space-5);
  border-radius: var(--r-radius-md);
  text-decoration: none;
  color: inherit;
  background: transparent;
  border: 1px solid transparent;
  transition:
    background var(--r-motion-fast) var(--r-motion-ease-out),
    border-color var(--r-motion-fast) var(--r-motion-ease-out),
    transform var(--r-motion-fast) var(--r-motion-ease-out);
}

.r-home-empty__choice:hover,
.r-home-empty__choice:focus-visible {
  background: color-mix(in srgb, var(--r-color-brand-primary) 6%, transparent);
  border-color: color-mix(
    in srgb,
    var(--r-color-brand-primary) 35%,
    transparent
  );
  transform: translateY(-2px);
}

.r-home-empty__choice-icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: var(--r-radius-md);
  background: color-mix(in srgb, var(--r-color-brand-primary) 12%, transparent);
  color: var(--r-color-brand-primary);
}

.r-home-empty__choice-title {
  margin: 0;
  font-size: var(--r-font-size-lg);
  font-weight: var(--r-font-weight-semibold);
  color: var(--r-color-fg);
}

.r-home-empty__choice-desc {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-sm);
  line-height: var(--r-line-height-relaxed);
  flex: 1 1 auto;
}

.r-home-empty__choice-cta {
  display: inline-flex;
  align-items: center;
  gap: var(--r-space-1);
  color: var(--r-color-brand-primary);
  font-size: var(--r-font-size-sm);
  font-weight: var(--r-font-weight-semibold);
  margin-top: var(--r-space-1);
  transition: gap var(--r-motion-fast) var(--r-motion-ease-out);
}

.r-home-empty__choice:hover .r-home-empty__choice-cta,
.r-home-empty__choice:focus-visible .r-home-empty__choice-cta {
  gap: var(--r-space-2);
}
</style>
