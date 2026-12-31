<script setup lang="ts">
// LibraryManagement: v2-native rewrite. Uses the shared `RTabNav`
// primitive for the underline tabs (same component Game Details uses)
// and keeps the `?tab=` query param so deep links still work.
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ConfigFileAlerts from "@/components/Settings/ConfigFileAlerts.vue";
import DuplicatesSection from "@/components/Settings/DuplicatesSection.vue";
import ExcludedSection from "@/components/Settings/ExcludedSection.vue";
import FolderMappingsSection from "@/components/Settings/FolderMappingsSection.vue";
import LibraryHealthSection from "@/components/Settings/LibraryHealthSection.vue";
import MetadataManagerSection from "@/components/Settings/MetadataManagerSection.vue";
import MetadataToolsSection from "@/components/Settings/MetadataToolsSection.vue";
import MissingFirmwareSection from "@/components/Settings/MissingFirmwareSection.vue";
import MissingGamesSection from "@/components/Settings/MissingGamesSection.vue";
import { useRouteQueryParam } from "@/composables/useRouteQueryParam";
import { RTabNav, type RTabNavItem } from "@/lib";
import storePermissions from "@/stores/permissions";

const { t } = useI18n();
const permissions = storePermissions();

type Tab =
  | "mapping"
  | "excluded"
  | "missing"
  | "missing-firmware"
  | "duplicates"
  | "health"
  | "metadata";
const validTabs: readonly Tab[] = [
  "mapping",
  "excluded",
  "missing",
  "missing-firmware",
  "duplicates",
  "health",
  "metadata",
];

const tab = useRouteQueryParam("tab", "mapping", validTabs);
// Bumped when a metadata tool saves, so the missing-metadata counts reload.
const metadataVersion = ref(0);

const tabs = computed<RTabNavItem[]>(() => [
  {
    id: "mapping",
    label: t("settings.folder-mappings"),
    icon: "mdi-folder-multiple-outline",
  },
  {
    id: "excluded",
    label: t("settings.excluded"),
    icon: "mdi-eye-off-outline",
  },
  {
    id: "missing",
    label: t("settings.missing-games-tab"),
    icon: "mdi-folder-question-outline",
  },
  {
    id: "missing-firmware",
    label: t("settings.missing-firmware-tab"),
    icon: "mdi-memory",
  },
  {
    id: "duplicates",
    label: t("settings.duplicates-tab"),
    icon: "mdi-content-duplicate",
  },
  {
    id: "health",
    label: t(
      permissions.isAdmin ? "settings.doctor-title" : "settings.health-tab",
    ),
    icon: "mdi-heart-pulse",
  },
  ...(permissions.isAdmin
    ? [
        {
          id: "metadata",
          label: t("settings.metadata-manager-title"),
          icon: "mdi-database-edit-outline",
        },
      ]
    : []),
]);

// Bridge between RTabNav's string modelValue and our Tab union.
const tabModel = computed<string>({
  get: () => tab.value,
  set: (v) => {
    if ((validTabs as readonly string[]).includes(v)) tab.value = v as Tab;
  },
});
</script>

<template>
  <div class="r-section-stack">
    <ConfigFileAlerts />

    <RTabNav v-model="tabModel" :items="tabs" />

    <FolderMappingsSection v-if="tab === 'mapping'" />
    <ExcludedSection v-else-if="tab === 'excluded'" />
    <MissingGamesSection v-else-if="tab === 'missing'" />
    <MissingFirmwareSection v-else-if="tab === 'missing-firmware'" />
    <DuplicatesSection v-else-if="tab === 'duplicates'" />
    <template v-else-if="tab === 'metadata' && permissions.isAdmin">
      <MetadataManagerSection :key="metadataVersion" />
      <!-- rommking: suggestions, history and undo, backup -->
      <MetadataToolsSection @changed="metadataVersion++" />
    </template>
    <LibraryHealthSection v-else-if="tab === 'health' || tab === 'metadata'" />
  </div>
</template>
