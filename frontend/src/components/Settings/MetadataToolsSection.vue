<script setup lang="ts">
// MetadataToolsSection (rommking): Metadata Manager phase 2, under the
// missing-metadata checks: suggestions, change history with undo, and a
// backup of every game's own metadata. Administrators only.
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import MetadataBackup from "@/components/Settings/MetadataBackup.vue";
import MetadataHistory from "@/components/Settings/MetadataHistory.vue";
import MetadataSuggestions from "@/components/Settings/MetadataSuggestions.vue";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import { RTabNav, type RTabNavItem } from "@/lib";

const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();

type Tool = "suggestions" | "history" | "backup";
const tool = ref<Tool>("suggestions");
const tabs = computed<RTabNavItem[]>(() => [
  {
    id: "suggestions",
    label: t("settings.metadata-suggestions-tab"),
    icon: "mdi-lightbulb-on-outline",
  },
  {
    id: "history",
    label: t("settings.metadata-history-tab"),
    icon: "mdi-history",
  },
  {
    id: "backup",
    label: t("settings.metadata-backup-tab"),
    icon: "mdi-content-save-cog-outline",
  },
]);
const model = computed({
  get: () => tool.value,
  set: (value: string) => (tool.value = value as Tool),
});
</script>

<template>
  <SettingsSection
    :title="t('settings.metadata-tools-title')"
    icon="mdi-toolbox-outline"
  >
    <div class="r-metadata-tools">
      <RTabNav v-model="model" :items="tabs" />
      <MetadataSuggestions
        v-if="tool === 'suggestions'"
        @changed="emit('changed')"
      />
      <MetadataHistory
        v-else-if="tool === 'history'"
        @changed="emit('changed')"
      />
      <MetadataBackup v-else @changed="emit('changed')" />
    </div>
  </SettingsSection>
</template>

<style scoped>
.r-metadata-tools {
  display: grid;
  gap: var(--r-space-3);
  padding: var(--r-space-4);
  min-width: 0;
}

.r-metadata-tools :deep(.r-metadata-tools__panel) {
  display: grid;
  gap: var(--r-space-3);
  min-width: 0;
}

.r-metadata-tools :deep(p) {
  margin: 0;
  color: var(--r-color-fg-secondary);
  overflow-wrap: anywhere;
}

.r-metadata-tools :deep(.r-metadata-tools__toolbar) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--r-space-2);
}

.r-metadata-tools :deep(.r-metadata-tools__toolbar > p) {
  flex: 1 1 220px;
}

.r-metadata-tools :deep(.r-metadata-tools__field) {
  flex: 0 1 260px;
  min-width: 180px;
}

.r-metadata-tools :deep(.r-metadata-tools__loading) {
  display: grid;
  place-items: center;
  min-height: 100px;
}

.r-metadata-tools :deep(.r-metadata-tools__list) {
  list-style: none;
  padding: 0;
  margin: 0;
}

.r-metadata-tools :deep(.r-metadata-tools__list > li) {
  display: flex;
  align-items: center;
  gap: var(--r-space-3);
  padding: var(--r-space-2) 0;
  border-top: 1px solid var(--r-color-border);
  overflow-wrap: anywhere;
}

.r-metadata-tools :deep(.r-metadata-tools__list > li > :first-child) {
  flex: 1 1 200px;
  min-width: 0;
}

.r-metadata-tools :deep(.r-metadata-tools__detail) {
  display: grid;
  gap: 2px;
  flex: 1 1 220px;
  min-width: 0;
}

.r-metadata-tools :deep(.r-metadata-tools__detail > span) {
  display: block;
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-sm);
}

.r-metadata-tools :deep(.r-metadata-tools__change) {
  color: inherit;
}

.r-metadata-tools :deep(.r-metadata-tools__detail .r-icon) {
  vertical-align: -2px;
  margin: 0 2px;
}

.r-metadata-tools :deep(.r-metadata-tools__change strong) {
  margin-right: 4px;
}

.r-metadata-tools :deep(.r-metadata-tools__change s) {
  color: var(--r-color-fg-secondary);
}

.r-metadata-tools :deep(.r-metadata-tools__game) {
  color: inherit;
  font-weight: 600;
  text-decoration: none;
}

.r-metadata-tools :deep(.r-metadata-tools__actions) {
  display: flex;
  align-items: center;
  gap: var(--r-space-1);
  flex: 0 0 auto;
}

.r-metadata-tools :deep(.r-metadata-tools__link) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  color: inherit;
}

.r-metadata-tools :deep(.r-metadata-tools__tag) {
  padding: 2px var(--r-space-2);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-full, 999px);
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-sm);
}

html[data-bp~="xs"] .r-metadata-tools :deep(.r-metadata-tools__list > li) {
  flex-wrap: wrap;
}

html[data-bp~="xs"] .r-metadata-tools :deep(.r-metadata-tools__actions) {
  margin-left: auto;
}
</style>
