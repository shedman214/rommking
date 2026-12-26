<script setup lang="ts">
// BezelPicker (rommking): the game page's choice of border, shown as a small
// preview of each one plus "No border". The pick is shared with the play
// screen, the in-game Border button and streamed games (useGameBezels).
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { BEZEL_OFF, useGameBezels } from "@/composables/useGameBezels";
import { RIcon } from "@/lib";

const props = defineProps<{ romId: number }>();
const { t } = useI18n();
const { options, pick } = useGameBezels(computed(() => props.romId));
const touchScreen = navigator.maxTouchPoints > 0;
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
        @click="pick = option.key"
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
        @click="pick = BEZEL_OFF"
      >
        <span class="r-bezel-picker__frame r-bezel-picker__frame--off">
          <RIcon icon="mdi-cancel" size="22" />
        </span>
        <span class="r-bezel-picker__label">{{ t("play.bezel-off") }}</span>
      </button>
    </div>
    <p class="r-bezel-picker__note">
      {{ touchScreen ? t("play.bezel-note-touch") : t("play.bezel-note") }}
    </p>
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
</style>
