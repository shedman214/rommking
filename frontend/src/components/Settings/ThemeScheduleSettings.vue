<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import {
  isThemeTime,
  normalizeThemeSchedule,
} from "@/composables/useThemeMode/schedule";
import { RSelect } from "@/lib";

defineOptions({ inheritAttrs: false });

const day = defineModel<string>("day", { required: true });
const night = defineModel<string>("night", { required: true });
const { t } = useI18n();

const normalized = computed(() =>
  normalizeThemeSchedule(day.value, night.value),
);
const times = Array.from({ length: 48 }, (_, index) => {
  const hours = String(Math.floor(index / 2)).padStart(2, "0");
  return `${hours}:${index % 2 ? "30" : "00"}`;
});
const dayItems = computed(() =>
  [...new Set([...times, normalized.value.day])]
    .sort()
    .filter((time) => time !== normalized.value.night),
);
const nightItems = computed(() =>
  [...new Set([...times, normalized.value.night])]
    .sort()
    .filter((time) => time !== normalized.value.day),
);

function setDay(value: unknown) {
  if (isThemeTime(value) && value !== normalized.value.night) day.value = value;
}

function setNight(value: unknown) {
  if (isThemeTime(value) && value !== normalized.value.day) night.value = value;
}
</script>

<template>
  <div class="r-theme-schedule">
    <div class="r-theme-schedule__fields">
      <RSelect
        :model-value="normalized.day"
        :items="dayItems"
        :label="t('settings.theme-day-start')"
        prefix-label="stacked"
        hide-details
        @update:model-value="setDay"
      />
      <RSelect
        :model-value="normalized.night"
        :items="nightItems"
        :label="t('settings.theme-night-start')"
        prefix-label="stacked"
        hide-details
        @update:model-value="setNight"
      />
    </div>
    <p>{{ t("settings.theme-schedule-desc") }}</p>
  </div>
</template>

<style scoped>
.r-theme-schedule {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  padding: 0 var(--r-space-4) var(--r-space-4);
}
.r-theme-schedule__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--r-space-3);
}
.r-theme-schedule p {
  color: var(--r-color-fg-muted);
  font-size: var(--r-font-size-xs);
}
html[data-bp~="xs"] .r-theme-schedule__fields {
  grid-template-columns: minmax(0, 1fr);
}
</style>
