<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { FailingGameSchema } from "@/__generated__";
import { RButton, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import api from "@/services/api";
import duplicatesApi from "@/services/api/duplicates";
import firmwareApi from "@/services/api/firmware";

const props = defineProps<{ loading: boolean }>();
const emit = defineEmits<{ refresh: [] }>();
const { t } = useI18n();
const checking = ref(false);
const duplicateGroups = ref<number | null>(null);
const missingFirmware = ref<number | null>(null);
const failures = ref<FailingGameSchema[] | null>(null);
const expanded = ref(false);

const busy = computed(() => props.loading || checking.value);
const failureCount = computed(() => failures.value?.length ?? null);
const checks = computed(() => [
  {
    id: "duplicates",
    title: t("settings.doctor-duplicate-groups"),
    icon: "mdi-content-duplicate",
    count: duplicateGroups.value,
  },
  {
    id: "missing-firmware",
    title: t("settings.missing-firmware-tab"),
    icon: "mdi-memory",
    count: missingFirmware.value,
  },
]);

async function load() {
  if (checking.value) return;
  checking.value = true;
  duplicateGroups.value = null;
  missingFirmware.value = null;
  failures.value = null;
  expanded.value = false;
  await Promise.all([
    duplicatesApi
      .getDuplicateGroups()
      .then(({ data }) => (duplicateGroups.value = data.length))
      .catch(() => null),
    firmwareApi
      .getFirmware({ missing: true })
      .then(({ data }) => (missingFirmware.value = data.length))
      .catch(() => null),
    api
      .get<FailingGameSchema[]>("/compatibility/launch-failures")
      .then(({ data }) => (failures.value = data))
      .catch(() => null),
  ]);
  checking.value = false;
}

function refresh() {
  if (busy.value) return;
  emit("refresh");
  void load();
}

function countLabel(count: number | null): string | number {
  if (count !== null) return count;
  return t(checking.value ? "common.loading" : "settings.doctor-unavailable");
}

onMounted(load);
</script>

<template>
  <div class="r-doctor">
    <div class="r-doctor__toolbar">
      <p>{{ t("settings.doctor-read-only") }}</p>
      <RButton
        variant="outlined"
        size="small"
        prepend-icon="mdi-refresh"
        :loading="busy"
        :disabled="busy"
        @click="refresh"
      >
        {{ t("settings.doctor-refresh") }}
      </RButton>
    </div>
    <div class="r-doctor__grid" :aria-busy="checking">
      <RouterLink
        v-for="check in checks"
        :key="check.id"
        :to="{ name: ROUTES.LIBRARY_MANAGEMENT, query: { tab: check.id } }"
        :data-test="check.id"
        class="r-doctor__card"
      >
        <span class="r-doctor__label">
          <RIcon :icon="check.icon" size="18" />
          {{ check.title }}
        </span>
        <strong
          class="r-doctor__count"
          :class="{ 'r-doctor__count--issue': (check.count ?? 0) > 0 }"
        >
          {{ countLabel(check.count) }}
        </strong>
        <RIcon icon="mdi-chevron-right" size="18" class="r-doctor__chevron" />
      </RouterLink>
      <button
        type="button"
        data-test="launch-failures"
        class="r-doctor__card"
        :aria-expanded="expanded"
        :disabled="!failureCount"
        @click="expanded = !expanded"
      >
        <span class="r-doctor__label">
          <RIcon icon="mdi-alert-circle-outline" size="18" />
          {{ t("settings.health-launch-failures") }}
        </span>
        <strong
          class="r-doctor__count"
          :class="{ 'r-doctor__count--issue': (failureCount ?? 0) > 0 }"
        >
          {{ countLabel(failureCount) }}
        </strong>
        <RIcon
          v-if="failureCount"
          :icon="expanded ? 'mdi-chevron-up' : 'mdi-chevron-down'"
          size="18"
          class="r-doctor__chevron"
        />
      </button>
    </div>
    <p class="r-doctor__hint">{{ t("settings.doctor-firmware-hint") }}</p>
    <div v-if="expanded && failures?.length" class="r-doctor__failures">
      <p class="r-doctor__hint">
        {{ t("settings.health-launch-failures-hint") }}
      </p>
      <ul>
        <li v-for="game in failures" :key="game.rom_id">
          <RouterLink :to="{ name: ROUTES.ROM, params: { rom: game.rom_id } }">
            <strong>{{ game.name }} ({{ game.failures }}×)</strong>
            <span>{{ game.platform_name }} · {{ game.detail }}</span>
          </RouterLink>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.r-doctor {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 20px;
}
.r-doctor__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}
.r-doctor__toolbar p {
  flex: 1 1 220px;
  margin: 0;
  color: var(--r-color-fg-secondary);
}
.r-doctor__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
  gap: 8px;
}
.r-doctor__card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  min-height: 88px;
  padding: 12px 30px 12px 12px;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  background: var(--r-color-bg-elevated);
  color: inherit;
  font: inherit;
  text-align: left;
  text-decoration: none;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.r-doctor__card:hover:not(:disabled) {
  background: var(--r-color-surface-hover);
}
.r-doctor__card:disabled {
  cursor: default;
}
.r-doctor__label {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--r-color-fg-secondary);
}
.r-doctor__count {
  font-size: 20px;
  font-weight: var(--r-font-weight-bold);
}
.r-doctor__count--issue {
  color: var(--r-color-warning);
}
.r-doctor__chevron {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
}
.r-doctor__hint {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 12px;
}
.r-doctor__failures ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
.r-doctor__failures a {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 44px;
  padding: 6px 0;
  color: inherit;
  overflow-wrap: anywhere;
}
.r-doctor__failures span {
  color: var(--r-color-fg-secondary);
  font-size: 12px;
}
html[data-bp~="xs"] .r-doctor__grid {
  grid-template-columns: 1fr;
}
</style>
