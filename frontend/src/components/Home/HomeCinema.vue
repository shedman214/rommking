<script setup lang="ts">
import { useIntersectionObserver } from "@vueuse/core";
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { GameCard } from "@/components/GameCard";
import GameCover from "@/components/shared/GameCover.vue";
import PlatformIcon from "@/components/shared/PlatformIcon.vue";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { RButton, RSelect } from "@/lib";
import { ROUTES } from "@/plugins/router";
import romApi, { CINEMA_ORDERS, type CinemaOrder } from "@/services/api/rom";
import type { SimpleRom } from "@/stores/roms";
import { FRONTEND_RESOURCES_PATH } from "@/utils";
import {
  HOME_LAYOUT_OPTIONS,
  resolveHomeLayout,
  type HomeLayout,
} from "./homeLayout";

const props = defineProps<{
  roms: readonly SimpleRom[];
  continueRoms: readonly SimpleRom[];
  continueLoading?: boolean;
}>();
const emit = defineEmits<{ layout: [HomeLayout] }>();
const { t } = useI18n();
const legacyCinema = useUserLocalStorage("settings.homeCinema", false);
const savedLayout = useUserLocalStorage("settings.homeLayout", "");
const layout = computed(() =>
  resolveHomeLayout(savedLayout.value, legacyCinema.value),
);
watch(layout, (value) => emit("layout", value), { immediate: true });

type HomeCinemaOrder = CinemaOrder | "continue";
const cinemaOrder = useUserLocalStorage<HomeCinemaOrder>(
  "settings.homeCinemaOrder",
  "mix",
);
const collectionOrderLabels: Partial<Record<CinemaOrder, string>> = {
  favorites: "home.widget-library-favorites",
  wishlist: "rom.status-wishlist",
};
const orderItems = computed(() => [
  ...CINEMA_ORDERS.map((order) => ({
    value: order,
    title: t(collectionOrderLabels[order] ?? `home.cinema-order-${order}`),
  })),
  { value: "continue", title: t("home.continue-playing") },
]);
const orderedRoms = ref<readonly SimpleRom[] | null>(null);
const orderLoading = ref(false);
const orderError = ref(false);
const cinematic = computed(
  () => layout.value === "cinema" || layout.value === "cover-flow",
);
watch(
  [cinematic, cinemaOrder],
  async ([active, order], _previous, onCleanup) => {
    orderedRoms.value = null;
    orderLoading.value = false;
    orderError.value = false;
    if (
      !active ||
      order === "mix" ||
      order === "continue" ||
      !CINEMA_ORDERS.includes(order)
    )
      return;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    orderLoading.value = true;
    try {
      const picked = await romApi.getCinemaRoms(order, controller.signal);
      if (!controller.signal.aborted)
        orderedRoms.value = picked.length ? picked : null;
    } catch {
      // Unrestricted orders keep the home page's own pick on failure.
      if (!controller.signal.aborted) {
        orderedRoms.value = null;
        orderError.value = true;
      }
    } finally {
      if (!controller.signal.aborted) orderLoading.value = false;
    }
  },
  { immediate: true },
);
// rommking: the console's own logo (from ScreenScraper, saved per platform
// folder in the resources), with the console icon when there is none.
function platformLogo(fsSlug: string): string {
  return `${FRONTEND_RESOURCES_PATH}/platform-logos/${encodeURIComponent(fsSlug)}.png`;
}
const failedLogos = reactive(new Set<string>());

const index = ref(0);
const restrictedOrder = computed(
  () =>
    cinemaOrder.value === "achievements" ||
    cinemaOrder.value === "favorites" ||
    cinemaOrder.value === "wishlist",
);
const shownRoms = computed(() =>
  cinemaOrder.value === "continue"
    ? props.continueRoms
    : restrictedOrder.value
      ? (orderedRoms.value ?? [])
      : (orderedRoms.value ?? props.roms),
);
watch(
  () => shownRoms.value.map((rom) => rom.id).join(","),
  () => (index.value = 0),
);
const featured = computed(() => shownRoms.value[index.value] ?? null);
// rommking: the wide banner the game page shows (fetched from SteamGridDB,
// 1920 x 620) comes first, then any provider fanart, then a screenshot. A
// missing file moves on to the next one.
const backdropCandidates = computed(() => {
  const rom = featured.value;
  if (!rom) return [];
  return [
    `${FRONTEND_RESOURCES_PATH}/roms/${rom.platform_id}/${rom.id}/fanart/fanart.webp`,
    rom.media_urls.fanart,
    rom.merged_screenshots[0],
  ].filter((url): url is string => Boolean(url));
});
const backdropStep = ref(0);
watch(featured, () => (backdropStep.value = 0));
const backdrop = computed(
  () => backdropCandidates.value[backdropStep.value] ?? null,
);
function backdropFailed() {
  backdropStep.value += 1;
}
// rommking: a small picture (a Game Boy screenshot is 240 px wide) is shown
// sharp at its own shape on the right, over a blurred copy that fills the
// banner, instead of being stretched into a blur. Wide art fills the banner.
const SMALL_ART_WIDTH = 800;
const smallArt = ref(false);
watch(backdrop, () => {
  smallArt.value = backdropStep.value >= 2;
});
function measureBackdrop(event: Event) {
  const img = event.target as HTMLImageElement;
  smallArt.value =
    img.naturalWidth < SMALL_ART_WIDTH ||
    img.naturalWidth / Math.max(img.naturalHeight, 1) < 1.5;
}
watch(
  () => shownRoms.value.length,
  (length) => {
    if (index.value >= length) index.value = 0;
  },
);

const flowTrack = ref<HTMLElement | null>(null);
const flowItems = computed(() => {
  const count = shownRoms.value.length;
  const size = Math.min(5, count);
  const first = index.value - Math.floor(size / 2);
  return Array.from({ length: size }, (_, offset) => {
    const position = (first + offset + count) % count;
    return {
      rom: shownRoms.value[position]!,
      side: offset - Math.floor(size / 2),
    };
  });
});

watch(
  [layout, index],
  async () => {
    await nextTick();
    const track = flowTrack.value;
    const current = track?.querySelector<HTMLElement>("[data-current='true']");
    if (track && current) {
      track.scrollLeft =
        current.offsetLeft + current.offsetWidth / 2 - track.clientWidth / 2;
    }
  },
  { immediate: true },
);

function step(delta: number) {
  const count = shownRoms.value.length;
  if (count > 0) index.value = (index.value + delta + count) % count;
}

// rommking: the featured game moves on by itself, every 10 seconds unless
// the player picks another pace or turns it off (0). It waits while the
// banner is hovered, focused, offscreen or in a hidden tab, and a manual
// step starts the wait again.
const ROTATE_CHOICES = [0, 5, 10, 15, 30, 60, 120, 300, 600];
const rotateSeconds = useUserLocalStorage("settings.homeCinemaRotate", 10);
const rotateItems = computed(() =>
  ROTATE_CHOICES.map((seconds) => ({
    value: seconds,
    title:
      seconds === 0
        ? t("home.cinema-rotate-off")
        : seconds < 60
          ? t("home.cinema-rotate-seconds", { n: seconds })
          : t("home.cinema-rotate-minutes", { n: seconds / 60 }),
  })),
);
const cinemaRoot = ref<HTMLElement | null>(null);
const cinemaVisible = ref(true);
useIntersectionObserver(cinemaRoot, ([entry]) => {
  if (entry) cinemaVisible.value = entry.isIntersecting;
});
const rotatePaused = ref(false);
const pageHidden = ref(document.hidden);
function onVisibility() {
  pageHidden.value = document.hidden;
}
document.addEventListener("visibilitychange", onVisibility);
let rotateTimer: ReturnType<typeof setTimeout> | null = null;
function clearRotate() {
  if (rotateTimer) clearTimeout(rotateTimer);
  rotateTimer = null;
}
watch(
  [
    rotateSeconds,
    rotatePaused,
    pageHidden,
    cinemaVisible,
    layout,
    index,
    () => shownRoms.value.length,
  ],
  () => {
    clearRotate();
    const seconds = Number(rotateSeconds.value) || 0;
    if (
      seconds <= 0 ||
      rotatePaused.value ||
      pageHidden.value ||
      !cinemaVisible.value ||
      !cinematic.value ||
      shownRoms.value.length < 2
    )
      return;
    rotateTimer = setTimeout(() => step(1), seconds * 1000);
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  clearRotate();
  document.removeEventListener("visibilitychange", onVisibility);
});
</script>

<template>
  <section ref="cinemaRoot" class="r-home-cinema">
    <div class="r-home-cinema__nav r-home-cinema__toolbar">
      <RButton
        v-for="option in HOME_LAYOUT_OPTIONS"
        :key="option.id"
        :data-layout="option.id"
        class="r-home-cinema__layout"
        :prepend-icon="option.icon"
        variant="text"
        :color="layout === option.id ? 'primary' : undefined"
        :aria-pressed="layout === option.id"
        @click="savedLayout = option.id"
      >
        {{ t(option.label) }}
      </RButton>
      <template
        v-if="
          (layout === 'cinema' || layout === 'cover-flow') &&
          shownRoms.length > 1
        "
      >
        <div class="r-home-cinema__steps">
          <RButton
            icon="mdi-chevron-left"
            variant="text"
            :aria-label="t('home.widget-anniversaries-prev')"
            @click="step(-1)"
          />
          <RButton
            icon="mdi-chevron-right"
            variant="text"
            :aria-label="t('home.widget-anniversaries-next')"
            @click="step(1)"
          />
        </div>
      </template>
      <div
        v-if="layout === 'cinema' || layout === 'cover-flow'"
        class="r-home-cinema__pickers"
      >
        <RSelect
          v-model="cinemaOrder"
          class="r-home-cinema__picker"
          :items="orderItems"
          :label="t('home.cinema-order')"
          prepend-inner-icon="mdi-sort"
          variant="outlined"
          density="compact"
          hide-details
        />
        <RSelect
          v-if="shownRoms.length > 1"
          v-model="rotateSeconds"
          class="r-home-cinema__picker"
          :items="rotateItems"
          :label="t('home.cinema-rotate')"
          prepend-inner-icon="mdi-timer-outline"
          variant="outlined"
          density="compact"
          hide-details
        />
      </div>
    </div>
    <p
      v-if="cinematic && cinemaOrder === 'continue' && !featured"
      class="r-home-cinema__empty"
      role="status"
    >
      {{ t(continueLoading ? "common.loading" : "common.no-results") }}
    </p>
    <p
      v-if="cinematic && restrictedOrder && !featured"
      class="r-home-cinema__empty"
      role="status"
    >
      {{
        t(
          orderLoading
            ? "common.loading"
            : orderError
              ? cinemaOrder === "achievements"
                ? "home.cinema-achievements-unavailable"
                : "common.unknown-error"
              : "common.no-results",
        )
      }}
    </p>
    <div v-if="layout === 'cinema' && featured" class="r-home-cinema__nav">
      <RouterLink
        :key="featured.id"
        :to="{ name: ROUTES.ROM, params: { rom: featured.id } }"
        class="r-home-cinema__hero"
        data-focus-key="home-cinema-featured"
        @mouseenter="rotatePaused = true"
        @mouseleave="rotatePaused = false"
        @focusin="rotatePaused = true"
        @focusout="rotatePaused = false"
      >
        <template v-if="backdrop">
          <img
            v-if="smallArt"
            class="r-home-cinema__fill"
            :src="backdrop"
            alt=""
          />
          <img
            class="r-home-cinema__backdrop"
            :class="{ 'r-home-cinema__backdrop--small': smallArt }"
            :src="backdrop"
            alt=""
            @load="measureBackdrop"
            @error="backdropFailed"
          />
        </template>
        <div class="r-home-cinema__shade" />
        <div class="r-home-cinema__copy">
          <span class="r-home-cinema__platform">
            {{ featured.platform_display_name }}
            <span
              v-if="!failedLogos.has(featured.platform_fs_slug)"
              class="r-home-cinema__platform-logo"
            >
              <img
                :src="platformLogo(featured.platform_fs_slug)"
                alt=""
                @error="failedLogos.add(featured.platform_fs_slug)"
              />
            </span>
            <PlatformIcon
              v-else
              class="r-home-cinema__platform-icon"
              :slug="featured.platform_slug"
              :fs-slug="featured.platform_fs_slug"
              size="1.4em"
              :show-tooltip="false"
            />
          </span>
          <h2>{{ featured.name || featured.fs_name }}</h2>
          <span class="r-home-cinema__details">{{ t("common.details") }}</span>
        </div>
        <GameCover
          :rom="featured"
          :title="featured.name || featured.fs_name"
          :identified="featured.is_identified"
          force-style="cover_path"
          class="r-home-cinema__cover"
        />
      </RouterLink>
    </div>
    <div v-if="layout === 'cover-flow' && featured" class="r-home-cinema__flow">
      <div ref="flowTrack" class="r-home-cinema__nav r-home-cinema__flow-track">
        <div
          v-for="item in flowItems"
          :key="item.rom.id"
          :data-current="item.side === 0"
          class="r-home-cinema__flow-item"
          :class="{
            'r-home-cinema__flow-item--left': item.side < 0,
            'r-home-cinema__flow-item--right': item.side > 0,
          }"
        >
          <GameCard :rom="item.rom" size="lg" />
        </div>
      </div>
      <h2>{{ featured.name || featured.fs_name }}</h2>
    </div>
  </section>
</template>

<style scoped>
.r-home-cinema {
  margin: 0 var(--r-row-pad) var(--r-space-2);
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
}

.r-home-cinema__empty {
  padding: 24px;
  text-align: center;
  color: var(--r-color-fg-secondary);
}
.r-home-cinema__pickers {
  display: flex;
  flex-wrap: wrap;
  gap: var(--r-space-2);
  margin-left: auto;
}

.r-home-cinema__picker {
  width: 210px;
}

html[data-bp~="xs"] .r-home-cinema__pickers {
  margin-left: 0;
  flex-basis: 100%;
}

html[data-bp~="xs"] .r-home-cinema__picker {
  flex: 1 1 0;
  width: auto;
  min-width: 0;
}

.r-home-cinema__toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--r-space-1);
}

/* The arrows only group up on phones; elsewhere they sit in the row. */
.r-home-cinema__steps {
  display: contents;
}

/* Phones: two columns, with the fifth layout taking the remaining row. */
html[data-bp~="xs"] .r-home-cinema__toolbar {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--r-space-1) var(--r-space-2);
}

html[data-bp~="xs"] .r-home-cinema__layout {
  justify-content: flex-start;
  min-width: 0;
}

html[data-bp~="xs"] .r-home-cinema__layout[data-layout="tv"],
html[data-bp~="xs"] .r-home-cinema__steps,
html[data-bp~="xs"] .r-home-cinema__pickers {
  grid-column: 1 / -1;
}

html[data-bp~="xs"] .r-home-cinema__steps {
  display: flex;
  gap: var(--r-space-1);
}

.r-home-cinema__hero {
  display: flex;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  align-items: center;
  gap: var(--r-space-6);
  /* A wide banner like a media server's backdrop row: 1920 x 620 art fits. */
  aspect-ratio: 1920 / 620;
  min-height: 220px;
  max-height: 460px;
  width: 100%;
  padding: clamp(20px, 4vw, 60px);
  background: var(--r-color-overlay-scrim-strong);
  color: var(--r-color-overlay-fg);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  text-decoration: none;
}

.r-home-cinema__hero:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 2px;
}

.r-home-cinema__backdrop,
.r-home-cinema__fill,
.r-home-cinema__shade {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
  pointer-events: none;
}

.r-home-cinema__backdrop {
  object-fit: cover;
  object-position: center 30%;
}

/* Small art: sharp, at its own shape, on the right; the fill sits behind. */
.r-home-cinema__backdrop--small {
  left: auto;
  right: 0;
  width: auto;
  max-width: 70%;
  object-fit: contain;
  object-position: right center;
  image-rendering: pixelated;
  mask-image: linear-gradient(90deg, transparent, black 30%);
}

.r-home-cinema__fill {
  object-fit: cover;
  filter: blur(24px) saturate(1.2);
  transform: scale(1.15);
  opacity: 0.7;
}

/* Always dark behind the words, whatever the theme or the picture: solid on
   the left where the title sits, clear on the right, darker at the bottom. */
.r-home-cinema__shade {
  background:
    linear-gradient(
      90deg,
      var(--r-color-overlay-scrim-strong) 0%,
      var(--r-color-overlay-scrim-strong) 30%,
      var(--r-color-overlay-scrim-soft) 55%,
      transparent 80%
    ),
    linear-gradient(0deg, var(--r-color-overlay-scrim-soft), transparent 45%);
}

.r-home-cinema__copy {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  flex: 1 1 auto;
  min-width: 0;
}

.r-home-cinema__copy {
  max-width: 55%;
  color: var(--r-color-overlay-fg);
  text-shadow:
    0 2px 4px var(--r-color-overlay-scrim-strong),
    0 0 18px var(--r-color-overlay-scrim-strong);
}

.r-home-cinema__copy > span:first-child {
  color: var(--r-color-overlay-fg-secondary);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

/* rommking: the console's icon right after its name, as tall as the text. */
.r-home-cinema__platform {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
}

/* A light backing so dark logos (PlayStation, Nintendo DS) stay readable. */
.r-home-cinema__platform-logo {
  display: inline-flex;
  align-items: center;
  height: 1.7em;
  padding: 0.2em 0.5em;
  border-radius: var(--r-radius-sm);
  background: color-mix(in srgb, var(--r-color-overlay-fg) 88%, transparent);
  box-shadow: 0 1px 4px var(--r-color-overlay-scrim-soft);
}

.r-home-cinema__platform-logo img {
  display: block;
  height: 100%;
  width: auto;
  max-width: 9em;
  object-fit: contain;
}

.r-home-cinema__platform-icon {
  flex: none;
  filter: drop-shadow(0 1px 2px var(--r-color-overlay-scrim-strong));
}

.r-home-cinema__copy h2 {
  font-size: clamp(26px, 4vw, 54px);
  line-height: 1.1;
  margin: 0;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.r-home-cinema__details {
  align-self: flex-start;
  padding: var(--r-space-2) var(--r-space-4);
  border-radius: var(--r-radius-md);
  border: 1px solid var(--r-color-overlay-fg);
  color: var(--r-color-overlay-scrim-strong);
  background: var(--r-color-overlay-fg);
  font-weight: 600;
  text-shadow: none;
}

.r-home-cinema__cover {
  width: clamp(96px, 14vw, 200px);
  flex-shrink: 0;
  margin-left: auto;
  border-radius: var(--r-radius-md);
  box-shadow: 0 10px 30px var(--r-color-overlay-scrim-strong);
}

.r-home-cinema__flow {
  overflow: hidden;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
  text-align: center;
}

.r-home-cinema__flow h2 {
  margin: 0 var(--r-space-4) var(--r-space-4);
  font-size: var(--r-font-size-lg);
}

.r-home-cinema__flow-track {
  position: relative;
  display: flex;
  justify-content: safe center;
  gap: var(--r-space-2);
  overflow-x: auto;
  padding: var(--r-space-6);
  perspective: 1200px;
}

.r-home-cinema__flow-item {
  flex: 0 0 auto;
}

.r-home-cinema__flow-item--left {
  transform: rotateY(20deg) scale(0.88);
}

.r-home-cinema__flow-item--right {
  transform: rotateY(-20deg) scale(0.88);
}

.r-home-cinema__flow-item[data-current="true"] {
  transform: scale(1.08);
  z-index: 1;
}

.r-home-cinema__flow-item:focus-within {
  transform: none;
  z-index: 2;
}

html[data-bp~="xs"] .r-home-cinema__hero {
  aspect-ratio: auto;
  min-height: 180px;
  gap: var(--r-space-3);
  padding: var(--r-space-4);
}

html[data-bp~="xs"] .r-home-cinema__shade {
  background: linear-gradient(
    90deg,
    var(--r-color-overlay-scrim-strong) 50%,
    var(--r-color-overlay-scrim-soft)
  );
}

html[data-bp~="xs"] .r-home-cinema__copy {
  max-width: none;
}
</style>
