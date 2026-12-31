<script setup lang="ts">
// WidgetBar: horizontal scrollable rail of Home widgets. The render
// order is driven by `widgetOrder` (user-reorderable from Settings →
// Home → Widgets), the visible set by per-widget toggles. The rail
// itself disappears when every widget is off: no empty rail taking
// up vertical space.
import { useMutationObserver, useResizeObserver } from "@vueuse/core";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  shallowRef,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { useUISettings } from "@/composables/useUISettings";
import { useVisiblePoll } from "@/composables/useVisiblePoll";
import { RButton } from "@/lib";
import storeActivity from "@/stores/activity";
import { parseWidgetOrder, WIDGETS } from "./widgets";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const settings = useUISettings();
const { libraryStatsMode, widgetOrder, widgetPlayingNow } = settings;
const activityStore = storeActivity();

// A session whose heartbeat times out ends with no clear event, so the list
// is re-read while Home stays open.
const ACTIVITY_POLL_MS = 60_000;
const activityPoll = useVisiblePoll(
  () => void activityStore.fetchAll(),
  ACTIVITY_POLL_MS,
  { immediate: false },
);

// The card is unmounted while nobody is playing, so the bar keeps the activity
// list live and listens for new sessions.
watch(
  widgetPlayingNow,
  (enabled) => {
    if (!enabled) {
      activityPoll.pause();
      return;
    }
    activityStore.initSocket();
    void activityStore.fetchAll();
    activityPoll.resume();
  },
  { immediate: true },
);

const statsMode = computed<"compact" | "extended">(() =>
  libraryStatsMode.value === "extended" ? "extended" : "compact",
);

// Materialize the ordered list of currently-enabled widgets. Each
// entry pairs the registry def with the component-specific props
// needed by the bar's render loop.
const orderedWidgets = computed(() => {
  const order = parseWidgetOrder(widgetOrder.value);
  return order
    .map((id) => WIDGETS.find((w) => w.id === id))
    .filter((w): w is (typeof WIDGETS)[number] => Boolean(w))
    .filter((w) => Boolean(settings[w.enabledKey].value))
    .filter((w) => w.id !== "playingNow" || activityStore.activeCount > 0);
});

function widgetProps(id: string): Record<string, unknown> {
  if (id === "libraryStats") return { mode: statsMode.value };
  if (id === "gameOfWeek") return { weekly: true };
  return {};
}

const anyEnabled = computed(() => orderedWidgets.value.length > 0);

// The rail hides its scrollbar, and a mouse wheel only scrolls up and down,
// so on a desktop the cards past the right edge were out of reach. Arrows
// show on the side that has more cards, like the card rows below.
const railEl = ref<HTMLElement | null>(null);
const canLeft = ref(false);
const canRight = ref(false);

function updateScroll() {
  const el = railEl.value;
  if (!el) {
    canLeft.value = false;
    canRight.value = false;
    return;
  }
  canLeft.value = el.scrollLeft > 8;
  canRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 8;
}

let scrollFrame: number | null = null;
function scheduleScrollUpdate() {
  if (scrollFrame !== null) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = null;
    updateScroll();
  });
}

function scrollRail(dir: -1 | 1) {
  const el = railEl.value;
  if (!el) return;
  el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
}

// Cards are observed too: a widget that loads its data grows the rail's
// scrollWidth without resizing the rail itself.
const observedEls = shallowRef<HTMLElement[]>([]);
function collectObserved() {
  const el = railEl.value;
  observedEls.value = el
    ? [el, ...Array.from(el.children).filter((c) => c instanceof HTMLElement)]
    : [];
}
useResizeObserver(observedEls, () => updateScroll());
useMutationObserver(
  railEl,
  () => {
    collectObserved();
    updateScroll();
  },
  { childList: true },
);
watch(
  railEl,
  () =>
    void nextTick(() => {
      collectObserved();
      updateScroll();
    }),
  { immediate: true },
);
onBeforeUnmount(() => {
  if (scrollFrame !== null) cancelAnimationFrame(scrollFrame);
});

defineExpose({ updateScroll });
</script>

<template>
  <div v-if="anyEnabled" class="r-widget-bar-wrap">
    <RButton
      v-if="canLeft"
      icon="mdi-chevron-left"
      variant="translucent"
      class="r-widget-bar__arrow r-widget-bar__arrow--left"
      data-test="widget-bar-left"
      :aria-label="t('common.scroll-left')"
      @click="scrollRail(-1)"
    />
    <RButton
      v-if="canRight"
      icon="mdi-chevron-right"
      variant="translucent"
      class="r-widget-bar__arrow r-widget-bar__arrow--right"
      data-test="widget-bar-right"
      :aria-label="t('common.scroll-right')"
      @click="scrollRail(1)"
    />
    <div
      ref="railEl"
      class="r-widget-bar"
      data-test="widget-bar"
      @scroll.passive="scheduleScrollUpdate"
    >
      <component
        :is="w.component"
        v-for="w in orderedWidgets"
        :key="w.id"
        v-bind="widgetProps(w.id)"
      />
    </div>
  </div>
</template>

<style scoped>
.r-widget-bar-wrap {
  position: relative;
}
.r-widget-bar {
  display: flex;
  gap: 14px;
  flex-wrap: nowrap;
  /* Extra bottom padding so the rail breathes before the first
     CardRow underneath (Continue playing / Recently added). */
  padding: 16px var(--r-row-pad) 24px;
  /* The top padding is focus-ring room inside the scroller, not space above it. */
  margin-top: -16px;
  overflow-x: auto;
  overflow-y: visible;
  scrollbar-width: none;
}
.r-widget-bar::-webkit-scrollbar {
  display: none;
}
/* A widget can hide its own card (Anniversaries on an empty day) while staying
   mounted, so a rail with no cards collapses rather than leaving its padding. */
.r-widget-bar-wrap:not(:has(.r-widget-bar > *)) {
  display: none;
}
/* Centred on the cards (the rail has 16px focus room above and 24px below).
   Same dark scrim as the card-row arrows so they read over any widget. */
.r-widget-bar__arrow {
  position: absolute;
  top: calc(50% - 4px);
  transform: translateY(-50%);
  z-index: 10;
}
.r-widget-bar__arrow--left {
  left: 8px;
}
.r-widget-bar__arrow--right {
  right: 8px;
}
.r-widget-bar__arrow.r-button {
  background: var(--r-color-overlay-scrim-strong) !important;
  color: var(--r-color-overlay-fg-secondary) !important;
  backdrop-filter: blur(10px);
  opacity: 1;
}
.r-widget-bar__arrow.r-button:hover {
  background: color-mix(in srgb, black 88%, transparent) !important;
  color: var(--r-color-overlay-fg) !important;
}
/* Phones swipe the rail; arrows would cover the narrow cards. */
html[data-bp~="xs"] .r-widget-bar__arrow {
  display: none;
}
</style>
