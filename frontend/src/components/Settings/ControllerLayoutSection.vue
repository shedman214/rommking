<script setup lang="ts">
// ControllerLayoutSection (rommking): your own button layout for streamed
// RetroArch games, per platform. Each button can send a different button to
// the game (e.g. swap A and B). Saved with your account settings; RomM sends
// it when a stream starts and the streaming slot applies it for that session
// only. A layout set on a game's page wins over the platform's, and a game's
// own hand-made layout on the server wins over both.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import ControllerLayoutEditor from "@/components/Settings/ControllerLayoutEditor.vue";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import { useControllerLayouts } from "@/composables/useControllerLayouts";
import storePlatforms from "@/stores/platforms";

const { t } = useI18n();
const layouts = useControllerLayouts();
const platforms = storePlatforms();

const options = computed(() =>
  [...platforms.allPlatforms]
    .filter((p) => p.rom_count > 0)
    .sort((a, b) =>
      (a.display_name || a.name).localeCompare(b.display_name || b.name),
    ),
);
const platform = ref<string>("");
watch(
  options,
  (list) => {
    if (!platform.value && list.length) platform.value = list[0]!.slug;
  },
  { immediate: true },
);

const customised = computed(() => layouts.platformsWithLayout());
const platformName = (slug: string) =>
  platforms.allPlatforms.find((p) => p.slug === slug)?.display_name ?? slug;
</script>

<template>
  <SettingsSection
    :title="t('settings.controller-layout')"
    icon="mdi-gamepad-variant-outline"
  >
    <p class="r-cl-lay__intro">{{ t("settings.controller-layout-intro") }}</p>
    <label class="r-cl-lay__field" for="r-cl-lay-platform">
      <span>{{ t("settings.controller-layout-platform") }}</span>
      <select id="r-cl-lay-platform" v-model="platform">
        <option v-for="p in options" :key="p.slug" :value="p.slug">
          {{ p.display_name || p.name
          }}{{ customised.includes(p.slug) ? " ●" : "" }}
        </option>
      </select>
    </label>
    <ControllerLayoutEditor v-if="platform" :layout-key="platform" />
    <p v-if="customised.length" class="r-cl-lay__note">
      {{
        t("settings.controller-layout-custom", {
          list: customised.map(platformName).join(", "),
        })
      }}
    </p>
    <p class="r-cl-lay__note">{{ t("settings.controller-layout-per-game") }}</p>
  </SettingsSection>
</template>

<style scoped>
.r-cl-lay__intro,
.r-cl-lay__note {
  margin: 0 0 12px;
  color: var(--r-color-fg-secondary);
  font-size: 13px;
}
.r-cl-lay__note {
  margin: 12px 0 0;
}
.r-cl-lay__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 360px;
  margin-bottom: 12px;
}
.r-cl-lay__field span {
  font-size: 13px;
  color: var(--r-color-fg-secondary);
}
.r-cl-lay__field select {
  min-height: 40px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--r-color-border);
  background: var(--r-color-surface);
  color: inherit;
  font: inherit;
}
</style>
