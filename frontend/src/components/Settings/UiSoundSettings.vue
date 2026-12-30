<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useUiSound } from "@/composables/useUiSound";
import { RButton, RSelect } from "@/lib";
import { UI_SOUND_THEMES } from "@/utils/uiSound";

defineProps<{ disabled?: boolean }>();
const { t } = useI18n();
const { theme, uiSoundTheme, uiSoundVolume, play } = useUiSound();
const themes = computed(() =>
  UI_SOUND_THEMES.map((id) => ({
    title: t(`settings.ui-sound-${id}`),
    value: id,
  })),
);
const selected = computed({
  get: () => theme.value,
  set: (value) => {
    uiSoundTheme.value = value;
  },
});
const levels = ["10", "25", "50", "75", "100"].map((value) => ({
  value,
  title: `${value}%`,
}));
</script>

<template>
  <div class="r-ui-sound">
    <RSelect
      v-model="selected"
      :items="themes"
      :label="t('settings.ui-sound-theme')"
      prefix-label="stacked"
      hide-details
      :disabled="disabled"
    />
    <RSelect
      v-model="uiSoundVolume"
      :items="levels"
      :label="t('settings.ui-sound-volume')"
      prefix-label="stacked"
      hide-details
      :disabled="disabled || theme === 'off'"
    />
    <RButton
      data-ui-sound-preview
      variant="outlined"
      prepend-icon="mdi-volume-high"
      :disabled="disabled || theme === 'off'"
      @click="play('activate')"
    >
      {{ t("settings.ui-sound-preview") }}
    </RButton>
  </div>
</template>

<style scoped>
.r-ui-sound {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  min-width: 0;
}
</style>
