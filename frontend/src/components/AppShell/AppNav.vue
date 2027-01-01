<script setup lang="ts">
// AppNav: the top navigation. Logo on the left, centred tab pill of
// content destinations (Home / Platforms / Collections / Search), and
// a right cluster of utility chrome (scan and conversion indicators, the
// mini player on phones, user menu).
// Highlighting is derived from `route.path`
// rather than route names so gallery subroutes (e.g. /rom/:id) still
// light up the Home tab.
//
// Library tools (Scan / Upload) are administrative actions, not content
// destinations: they live in the user menu's Library group, keeping the
// primary nav focused on browsing destinations.
import { useWindowScroll } from "@vueuse/core";
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import ScanningIndicator from "@/components/AppShell/ScanningIndicator.vue";
import UserMenu from "@/components/AppShell/UserMenu.vue";
import RommLogo from "@/components/shared/RommLogo.vue";
import { useBreakpoint } from "@/composables/useBreakpoint";
import { useInstalledApp } from "@/composables/useInstalledApp";
import { useNavDestinations } from "@/composables/useNavDestinations";
import { useNavGlass } from "@/composables/useNavGlass";
import { useNavTitle } from "@/composables/useNavTitle";
import ConvertingIndicator from "@/islands/conversion/components/ConvertingIndicator.vue";
import NowPlayingPill from "@/islands/music/components/NowPlayingPill.vue";
import { RButton, RSegmentedControl } from "@/lib";

defineOptions({ inheritAttrs: false });

const { navEl, collapsedTitle } = useNavTitle();
const { t } = useI18n();
const { smAndDown, mdAndDown } = useBreakpoint();
const QuickControlCenter = defineAsyncComponent(
  () => import("./QuickControlCenter.vue"),
);
const quickControlsOpen = ref(false);

// Primary destinations + active-tab logic shared with BottomNav.
const { destinations: allTabs, activeId: activeTab } = useNavDestinations();

// rommking: in a narrow window the tab pill scrolls sideways; keep the
// current page's tab in view.
const centerEl = ref<HTMLElement | null>(null);
function revealActiveTab() {
  const box = centerEl.value;
  const active = box?.querySelector<HTMLElement>(
    ".r-segmented-control__btn--active",
  );
  updateOverflow();
  if (!box || !active || box.scrollWidth <= box.clientWidth) return;
  const boxRect = box.getBoundingClientRect();
  const tab = active.getBoundingClientRect();
  // Scroll only the pill (never the page) so the whole tab shows.
  if (tab.left < boxRect.left) box.scrollLeft -= boxRect.left - tab.left + 8;
  else if (tab.right > boxRect.right)
    box.scrollLeft += tab.right - boxRect.right + 8;
}
// Which ends of the pill have tabs scrolled out of view; each gets a fade
// so a narrow window shows that the bar scrolls.
const moreLeft = ref(false);
const moreRight = ref(false);
function updateOverflow() {
  const box = centerEl.value;
  if (!box) return;
  const max = box.scrollWidth - box.clientWidth;
  moreLeft.value = max > 1 && box.scrollLeft > 1;
  moreRight.value = max > 1 && box.scrollLeft < max - 1;
}
// A plain mouse wheel scrolls the pill sideways when it overflows.
function onWheel(event: WheelEvent) {
  const box = centerEl.value;
  if (!box || box.scrollWidth <= box.clientWidth) return;
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
  event.preventDefault();
  box.scrollLeft += event.deltaY;
  updateOverflow();
}
watch(
  activeTab,
  async () => {
    await nextTick();
    revealActiveTab();
  },
  { flush: "post", immediate: true },
);
let navResize: ResizeObserver | null = null;
onMounted(() => {
  void document.fonts?.ready.then(revealActiveTab);
  if (centerEl.value && typeof ResizeObserver !== "undefined") {
    navResize = new ResizeObserver(() => revealActiveTab());
    navResize.observe(centerEl.value);
  }
});
onBeforeUnmount(() => navResize?.disconnect());
// Every tab stays in the top bar; when the window is too narrow for all of
// them the pill scrolls sideways (fades mark the hidden ends).
const tabs = allTabs;

// At the top of the page the navbar is fully transparent so the page
// bg / cover art reads cleanly. Once the user scrolls, a `::before`
// pseudo-element fades in carrying the glass surface (bg + blur). The
// blur is **static** on the pseudo, with only `opacity` transitioning
// (transitioning `backdrop-filter` directly kept the blur layer alive
// and any hover repaint nearby would flash it).
const { innerScrolled, innerGlass, handoff, threshold } = useNavGlass();
const { y: windowScrollY } = useWindowScroll();
const scrolled = computed(
  () => windowScrollY.value > threshold || innerScrolled.value,
);

// rommking: an installed app window (Edge "Install app", home-screen app)
// has no browser toolbar, so Back and Reload sit next to the logo.
const { installedApp } = useInstalledApp();
const router = useRouter();
const route = useRoute();
// vue-router keeps the previous in-app location in history.state.back.
const canGoBack = ref(false);
watch(
  () => route?.fullPath,
  () => {
    canGoBack.value = Boolean(window.history.state?.back);
  },
  { immediate: true },
);
function goBack() {
  if (canGoBack.value) router?.back();
}
function reload() {
  window.location.reload();
}
</script>

<template>
  <header
    ref="navEl"
    class="r-nav-bar"
    :class="{
      'r-nav-bar--scrolled': scrolled,
      'r-nav-bar--instant': handoff,
      'r-nav-bar--glass-below': innerGlass,
    }"
  >
    <nav class="r-nav">
      <div class="r-nav__left">
        <div v-if="installedApp" class="r-nav__app-ctrls">
          <!-- Thin outline icons like a browser app window's title bar
               (Chrome/Edge installed apps, e.g. YouTube). -->
          <button
            type="button"
            class="r-nav__app-btn"
            :disabled="!canGoBack"
            :aria-label="t('common.back')"
            :title="t('common.back')"
            @click="goBack"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 12H4.5M11 5l-7 7 7 7" />
            </svg>
          </button>
          <button
            type="button"
            class="r-nav__app-btn"
            :aria-label="t('common.reload')"
            :title="t('common.reload')"
            @click="reload"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
              <path d="M19.5 4.5v4.2h-4.2" />
            </svg>
          </button>
        </div>
        <router-link to="/" class="r-nav__logo" :aria-label="t('common.home')">
          <RommLogo alt="" :width="32" />
          <RommLogo
            variant="wordmark"
            alt=""
            class="r-nav__logo-word"
            :width="70"
          />
        </router-link>
      </div>

      <span
        v-if="smAndDown"
        class="r-nav__title"
        :class="{ 'r-nav__title--visible': collapsedTitle }"
        aria-hidden="true"
      >
        <span class="r-nav__title-text">{{ collapsedTitle }}</span>
      </span>

      <div
        ref="centerEl"
        class="r-nav__center"
        :class="{
          'r-nav__center--more-left': moreLeft,
          'r-nav__center--more-right': moreRight,
        }"
        @scroll.passive="updateOverflow"
        @wheel="onWheel"
      >
        <RSegmentedControl
          :model-value="activeTab"
          :items="tabs"
          variant="tab"
          :aria-label="t('common.primary-navigation')"
        />
      </div>

      <div class="r-nav__right">
        <ScanningIndicator />
        <ConvertingIndicator />
        <NowPlayingPill v-if="smAndDown" />
        <RButton
          v-if="!mdAndDown"
          icon="mdi-tune-variant"
          variant="text"
          :aria-label="t('settings.quick-controls')"
          :tooltip="t('settings.quick-controls')"
          @click="quickControlsOpen = true"
        />
        <UserMenu @quick-controls="quickControlsOpen = true" />
      </div>
    </nav>
    <QuickControlCenter v-if="quickControlsOpen" v-model="quickControlsOpen" />
  </header>
</template>

<style scoped>
/* Fixed full-width strip. Transparent at rest so the page bg / cover
   art reads naturally; gains the glass surface once the user scrolls.
   The glass (bg + blur) lives on a `::before` pseudo-element so we
   can transition only its **opacity** between scrolled / not-scrolled
   instead of transitioning `backdrop-filter` directly. Transitioning
   backdrop-filter is notoriously expensive: the browser keeps the
   blur layer "alive" the whole time and any nearby hover repaint
   invalidates it, producing a one-frame flicker. Static blur +
   opacity-only transition keeps the compositor layer stable. */
.r-nav-bar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 100;
  height: var(--r-nav-h);
  padding: var(--r-safe-t) var(--r-safe-r) 0 var(--r-safe-l);
  /* Solid only in iOS browser tabs (global.css): Safari tints the status bar
     from this element's own colour and keeps it once seen. */
  background: var(--r-nav-bar-solid-bg, transparent);
  border-bottom: 1px solid transparent;
  transition: border-color var(--r-motion-med) var(--r-motion-ease-out);
}
.r-nav-bar::before {
  content: "";
  position: absolute;
  inset: 0;
  background: var(--r-glass-bar-bg);
  backdrop-filter: var(--r-glass-bar-filter);
  opacity: 0;
  pointer-events: none;
  z-index: -1;
  transition: opacity var(--r-motion-med) var(--r-motion-ease-out);
}
.r-nav-bar--scrolled::before {
  opacity: 1;
}
.r-nav-bar--scrolled {
  border-bottom-color: var(--r-color-border);
}
/* The glass is handed to a pinned toolbar below and back (useNavGlass). */
.r-nav-bar--instant,
.r-nav-bar--instant::before {
  transition: none;
}
.r-nav-bar--glass-below {
  border-bottom-color: transparent;
}
.r-nav-bar--glass-below::before {
  opacity: 0;
}

/* Grid `1fr auto 1fr` keeps the tab pill geometrically centred on the
   viewport regardless of the side clusters' widths. With flex +
   justify-content:center the pill drifts whenever logo and right
   cluster differ in size. The 1fr side columns absorb the imbalance
   so the middle column stays anchored at the viewport's true centre. */
.r-nav {
  height: 100%;
  width: 100%;
  display: grid;
  /* The tab pill may shrink (and scroll) so the side controls keep their
     full width; with room to spare the equal sides keep the pill centred. */
  grid-template-columns:
    minmax(max-content, 1fr) minmax(0, auto)
    minmax(max-content, 1fr);
  align-items: center;
  padding: 0 var(--r-row-pad);
  gap: 0;
  container: r-nav / inline-size;
}

.r-nav__left {
  display: flex;
  align-items: center;
  gap: 10px;
  justify-self: start;
  min-width: 0;
}
.r-nav__app-ctrls {
  display: flex;
  align-items: center;
  gap: 4px;
}
.r-nav__app-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--r-color-fg-muted);
  cursor: pointer;
  transition:
    background var(--r-motion-fast) ease,
    color var(--r-motion-fast) ease;
}
.r-nav__app-btn svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.r-nav__app-btn:hover:not(:disabled),
.r-nav__app-btn:focus-visible {
  background: color-mix(in srgb, var(--r-color-fg) 12%, transparent);
  color: var(--r-color-fg);
}
.r-nav__app-btn:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 1px;
}
.r-nav__app-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
html[data-bp~="xs"] .r-nav__left {
  gap: var(--r-space-2);
}

.r-nav__logo {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: var(--r-color-fg);
  flex-shrink: 0;
  justify-self: start;
  transition: filter var(--r-motion-med) var(--r-motion-ease-out);
}
.r-nav__logo:hover,
.r-nav__logo:focus-visible {
  filter: drop-shadow(
    0 0 6px color-mix(in srgb, var(--r-color-brand-primary) 55%, transparent)
  );
}
.r-nav__logo:focus-visible {
  outline: none;
}

.r-nav__logo-word {
  height: 22px;
  object-fit: contain;
  object-position: top;
}

.r-nav__center {
  display: flex;
  min-width: 0;
  max-width: 100%;
  /* Wider than the window: scroll sideways with a thin visible bar. */
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: thin;
  scrollbar-color: var(--r-color-border) transparent;
  overscroll-behavior-x: contain;
}
.r-nav__center > :deep(.r-segmented-control) {
  flex: none;
  /* margin: auto centres the pill when it fits, and keeps its start
     reachable when it overflows (justify-content: center would not). */
  margin: 0 auto;
}
.r-nav__center--more-right {
  mask-image: linear-gradient(to right, black calc(100% - 48px), transparent);
}
.r-nav__center--more-left {
  mask-image: linear-gradient(to left, black calc(100% - 48px), transparent);
}
.r-nav__center--more-left.r-nav__center--more-right {
  mask-image: linear-gradient(
    to right,
    transparent,
    black 48px,
    black calc(100% - 48px),
    transparent
  );
}
.r-nav__center::-webkit-scrollbar {
  height: 6px;
}
.r-nav__center::-webkit-scrollbar-thumb {
  background: var(--r-color-border);
  border-radius: 3px;
}

.r-nav__center :deep(.r-segmented-control__indicator) {
  background: color-mix(
    in srgb,
    var(--r-color-brand-primary) 14%,
    var(--r-color-surface)
  );
}
.r-nav__center :deep(.r-segmented-control__btn--active),
.r-nav__center :deep(.r-segmented-control__btn--active:hover) {
  color: var(--r-color-brand-primary);
  font-weight: var(--r-font-weight-medium);
}

.r-nav__right {
  display: flex;
  align-items: center;
  gap: 10px;
  justify-self: end;
}

/* Primary destinations move to BottomNav on phones and small tablets. */
html[data-bp~="sm-and-down"] .r-nav {
  grid-template-columns: auto minmax(0, 1fr) auto;
}
html[data-bp~="sm-and-down"] .r-nav__center {
  display: none;
}
/* Explicit columns, so a hidden logo doesn't shift its neighbours. */
html[data-bp~="sm-and-down"] .r-nav__title {
  grid-column: 2;
}
html[data-bp~="sm-and-down"] .r-nav__right {
  grid-column: 3;
}

/* The wordmark stays on the tablet range but drops on the tightest
   phones so the isotipo + user cluster have room. */
html[data-bp~="xs"] .r-nav__logo-word {
  display: none;
}
html[data-bp~="xs"] .r-nav__right {
  gap: var(--r-space-2);
}
/* Laptop widths keep the destination pill, which needs the wordmark's room;
   the isotipo stays as the home link. */
html[data-bp~="md-and-down"]:not([data-bp~="sm-and-down"]) .r-nav__logo-word {
  display: none;
}

.r-nav__title {
  min-width: 0;
  padding: 0 var(--r-space-3);
  container-type: inline-size;
  white-space: nowrap;
  text-align: center;
  color: var(--r-color-fg-heading);
  font-size: var(--r-font-size-lg);
  font-weight: var(--r-font-weight-bold);
  opacity: 0;
  transition: opacity var(--r-motion-med) var(--r-motion-ease-out);
}
.r-nav__title--visible {
  opacity: 1;
}
.r-nav__title-text {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Too narrow to read: show nothing rather than a clipped letter. */
@container (width < 48px) {
  .r-nav__title-text {
    visibility: hidden;
  }
}

/* The mini player beside status pills: drop decoration before controls.
   Widths are the nav's content box. */
@container r-nav (width < 800px) {
  .r-nav__right:has(.r-np-pill):has(.r-nav-status) :deep(.r-user) {
    padding: 3px !important;
  }
  .r-nav__right:has(.r-np-pill):has(.r-nav-status) :deep(.r-user__name),
  .r-nav__right:has(.r-np-pill):has(.r-nav-status) :deep(.r-user__chevron) {
    display: none;
  }
  .r-nav:has(.r-np-pill):has(.r-nav-status) .r-nav__logo-word {
    display: none;
  }
}
@container r-nav (width < 440px) {
  .r-nav__right:has(.r-np-pill):has(.r-nav-status ~ .r-nav-status)
    :deep(.r-nav-status-pill__counter) {
    display: none;
  }
}
@container r-nav (width < 380px) {
  .r-nav__right:has(.r-np-pill) :deep(.r-nav-status-pill__counter) {
    display: none;
  }
}
@container r-nav (width < 320px) {
  .r-nav:has(.r-np-pill):has(.r-nav-status ~ .r-nav-status) .r-nav__logo {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .r-nav__title {
    transition: none;
  }
}
</style>
