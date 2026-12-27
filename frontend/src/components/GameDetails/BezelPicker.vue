<script setup lang="ts">
// BezelPicker (rommking): the game page's choice of border, shown as a small
// preview of each one plus "No border". The pick is shared with the play
// screen, the in-game Border button and streamed games (useGameBezels).
// Hovering a border (mouse) or pressing and holding it (touch) shows it
// bigger; on touch the preview closes when the finger lifts, without picking.
import { BEZEL_OFF, useGameBezels } from "@/composables/useGameBezels";
import { RIcon } from "@/lib";
import { computed, onBeforeUnmount, ref } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ romId: number }>();
const { t } = useI18n();
const { options, pick } = useGameBezels(computed(() => props.romId));
const touchScreen = navigator.maxTouchPoints > 0;

const HOVER_DELAY_MS = 250;
const HOLD_DELAY_MS = 450;
const MOVE_SLOP_PX = 10;

type Preview = {
  url: string;
  label: string;
  touch: boolean;
  top: number;
  left: number;
  width: number;
};
const preview = ref<Preview | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
let downAt: { x: number; y: number } | null = null;
// Set when a press-and-hold opened the preview, so the click that follows
// the finger lifting doesn't also pick that border.
let swallowClick = false;

function clearTimer() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

// Mouse: float the preview above the tile (or below, if there's no room),
// kept inside the window. Touch: centre it, as the finger covers the tile.
function place(el: HTMLElement, touch: boolean) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(touch ? 720 : 560, vw - 24);
  const height = (width * 9) / 16 + 34;
  if (touch) {
    return {
      width,
      left: (vw - width) / 2,
      top: Math.max(12, (vh - height) / 2),
    };
  }
  const r = el.getBoundingClientRect();
  let top = r.top - height - 10;
  if (top < 8) top = r.bottom + 10;
  if (top + height > vh - 8) top = Math.max(8, (vh - height) / 2);
  const left = Math.min(
    Math.max(12, r.left + r.width / 2 - width / 2),
    vw - width - 12,
  );
  return { width, left, top };
}

function show(el: HTMLElement, url: string, label: string, touch: boolean) {
  preview.value = { url, label, touch, ...place(el, touch) };
}

function hide() {
  clearTimer();
  preview.value = null;
}

function onEnter(e: PointerEvent, url: string, label: string) {
  if (e.pointerType !== "mouse") return;
  const el = e.currentTarget as HTMLElement;
  clearTimer();
  timer = setTimeout(() => show(el, url, label, false), HOVER_DELAY_MS);
}

function onLeave(e: PointerEvent) {
  if (e.pointerType === "mouse") hide();
}

function onDown(e: PointerEvent, url: string, label: string) {
  if (e.pointerType === "mouse") return;
  const el = e.currentTarget as HTMLElement;
  downAt = { x: e.clientX, y: e.clientY };
  swallowClick = false;
  clearTimer();
  timer = setTimeout(() => {
    swallowClick = true;
    show(el, url, label, true);
  }, HOLD_DELAY_MS);
}

function onMove(e: PointerEvent) {
  if (!downAt || preview.value) return;
  if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > MOVE_SLOP_PX) {
    downAt = null;
    clearTimer();
  }
}

function onUp(e: PointerEvent) {
  if (e.pointerType === "mouse") return;
  downAt = null;
  hide();
}

function choose(key: string) {
  if (swallowClick) {
    swallowClick = false;
    return;
  }
  hide();
  pick.value = key;
}

onBeforeUnmount(hide);
</script>

<template>
  <div v-if="options.length" class="r-bezel-picker">
    <h4 class="r-bezel-picker__heading">
      <RIcon icon="mdi-image-frame" size="14" />
      {{ t("play.bezel") }}
    </h4>
    <div
      class="r-bezel-picker__grid"
      role="radiogroup"
      :aria-label="t('play.bezel')"
    >
      <button
        v-for="option in options"
        :key="option.key"
        type="button"
        role="radio"
        class="r-bezel-picker__tile"
        :class="{ 'r-bezel-picker__tile--on': pick === option.key }"
        :aria-checked="pick === option.key"
        @click="choose(option.key)"
        @pointerenter="onEnter($event, option.url, option.label)"
        @pointerleave="onLeave"
        @pointerdown="onDown($event, option.url, option.label)"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
        @contextmenu.prevent
        @blur="hide"
      >
        <span class="r-bezel-picker__frame">
          <img :src="option.url" alt="" loading="lazy" draggable="false" />
        </span>
        <span class="r-bezel-picker__label">{{ option.label }}</span>
      </button>
      <button
        type="button"
        role="radio"
        class="r-bezel-picker__tile"
        :class="{ 'r-bezel-picker__tile--on': pick === BEZEL_OFF }"
        :aria-checked="pick === BEZEL_OFF"
        @click="choose(BEZEL_OFF)"
      >
        <span class="r-bezel-picker__frame r-bezel-picker__frame--off">
          <RIcon icon="mdi-cancel" size="22" />
        </span>
        <span class="r-bezel-picker__label">{{ t("play.bezel-off") }}</span>
      </button>
    </div>
    <p class="r-bezel-picker__note">
      {{ touchScreen ? t("play.bezel-note-touch") : t("play.bezel-note") }}
      {{
        touchScreen
          ? t("play.bezel-preview-hint-touch")
          : t("play.bezel-preview-hint")
      }}
    </p>
    <Teleport to="body">
      <Transition name="r-bezel-preview">
        <div
          v-if="preview"
          class="r-bezel-preview"
          :class="{ 'r-bezel-preview--touch': preview.touch }"
          aria-hidden="true"
        >
          <figure
            class="r-bezel-preview__card"
            :style="{
              top: `${preview.top}px`,
              left: `${preview.left}px`,
              width: `${preview.width}px`,
            }"
          >
            <span class="r-bezel-preview__frame">
              <img :src="preview.url" alt="" draggable="false" />
            </span>
            <figcaption class="r-bezel-preview__label">
              {{ preview.label }}
            </figcaption>
          </figure>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.r-bezel-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.r-bezel-picker__heading {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: var(--r-font-weight-bold);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--r-color-fg-faint);
}
.r-bezel-picker__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
}
.r-bezel-picker__tile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px;
  border: 1px solid var(--r-color-border);
  border-radius: 10px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: left;
  font: inherit;
  /* Press-and-hold previews the border: no text selection or image menu. */
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.r-bezel-picker__tile:hover {
  border-color: var(--r-color-border-strong);
}
.r-bezel-picker__tile:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 2px;
}
.r-bezel-picker__tile--on {
  border-color: var(--r-color-brand-primary);
  box-shadow: 0 0 0 1px var(--r-color-brand-primary);
}
.r-bezel-picker__frame {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 16 / 9;
  border-radius: 6px;
  overflow: hidden;
  /* The window in a border is transparent; a dark screen shows its shape. */
  background: color-mix(in srgb, black 92%, white);
}
.r-bezel-picker__frame img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.r-bezel-picker__frame--off {
  color: var(--r-color-fg-faint);
}
.r-bezel-picker__label {
  font-size: 12px;
  line-height: 1.3;
  color: var(--r-color-fg-muted, inherit);
}
.r-bezel-picker__note {
  margin: 0;
  font-size: 12px;
  color: var(--r-color-fg-faint);
}

/* The bigger preview. Teleported to <body>; it never takes clicks. */
.r-bezel-preview {
  position: fixed;
  inset: 0;
  z-index: 9000;
  pointer-events: none;
}
.r-bezel-preview--touch {
  background: color-mix(in srgb, black 55%, transparent);
}
.r-bezel-preview__card {
  position: absolute;
  margin: 0;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border: 1px solid var(--r-color-border-strong);
  border-radius: 12px;
  /* Surface tokens are see-through: lay one over the solid page colour. */
  background:
    linear-gradient(var(--r-color-surface), var(--r-color-surface)),
    var(--r-color-bg);
  box-shadow: 0 18px 48px color-mix(in srgb, black 55%, transparent);
}
.r-bezel-preview__frame {
  display: flex;
  aspect-ratio: 16 / 9;
  border-radius: 8px;
  overflow: hidden;
  background: color-mix(in srgb, black 92%, white);
}
.r-bezel-preview__frame img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.r-bezel-preview__label {
  font-size: 13px;
  line-height: 1.3;
  color: var(--r-color-fg-muted, inherit);
}
.r-bezel-preview-enter-active,
.r-bezel-preview-leave-active {
  transition: opacity 0.12s ease;
}
.r-bezel-preview-enter-from,
.r-bezel-preview-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .r-bezel-preview-enter-active,
  .r-bezel-preview-leave-active {
    transition: none;
  }
}
</style>
