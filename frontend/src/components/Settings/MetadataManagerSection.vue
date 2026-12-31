<script setup lang="ts">
import type { Emitter } from "mitt";
import { computed, inject, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import BulkEditDialog from "@/components/Gallery/BulkEditDialog.vue";
import { BULK_EDIT_LIMIT } from "@/components/Gallery/bulkMetadata";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import { useCan } from "@/composables/useCan";
import { useFetchState } from "@/composables/useFetchState";
import { RButton, RCheckbox, RIcon, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import healthApi, {
  type HealthBucket,
  type LibraryHealth,
} from "@/services/api/libraryHealth";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import storePermissions from "@/stores/permissions";
import type { SimpleRom } from "@/stores/roms";
import type { Events } from "@/types/emitter";

const { t } = useI18n();
const auth = storeAuth();
const permissions = storePermissions();
const canEdit = useCan("rom.edit");
const emitter = inject<Emitter<Events>>("emitter");
const {
  state: health,
  isLoading,
  error,
  execute,
} = useFetchState<LibraryHealth | null>(healthApi.get, null);

type Category =
  | "no_cover"
  | "no_summary"
  | "no_genres"
  | "no_age_ratings"
  | "no_game_modes"
  | "no_developers"
  | "no_publishers"
  | "no_franchises";

const categories: { id: Category; label: string; icon: string }[] = [
  {
    id: "no_cover",
    label: "settings.health-no-cover",
    icon: "mdi-image-off-outline",
  },
  {
    id: "no_summary",
    label: "settings.health-no-summary",
    icon: "mdi-text-box-remove-outline",
  },
  { id: "no_genres", label: "rom.genres", icon: "mdi-shape-outline" },
  {
    id: "no_age_ratings",
    label: "rom.age-ratings",
    icon: "mdi-shield-check-outline",
  },
  {
    id: "no_game_modes",
    label: "rom.game-modes",
    icon: "mdi-gamepad-variant-outline",
  },
  { id: "no_developers", label: "rom.developers", icon: "mdi-code-braces" },
  { id: "no_publishers", label: "rom.publishers", icon: "mdi-domain" },
  { id: "no_franchises", label: "rom.franchises", icon: "mdi-bookshelf" },
];

const active = ref<Category>("no_genres");
const selected = ref<number[]>([]);
const bulkRoms = ref<SimpleRom[]>([]);
const preparing = ref(false);
const preparationError = ref(false);
let disposed = false;
onBeforeUnmount(() => (disposed = true));

const bucket = computed<HealthBucket | undefined>(
  () => health.value?.[active.value],
);
const canBulk = computed(
  () =>
    canEdit.value &&
    permissions.isAdmin &&
    active.value !== "no_cover" &&
    active.value !== "no_summary",
);
const allSelected = computed(
  () =>
    !!bucket.value?.items.length &&
    bucket.value.items.every((game) => selected.value.includes(game.id)),
);

watch(active, () => {
  selected.value = [];
  preparationError.value = false;
});
watch(
  () => auth.user?.id,
  () => {
    selected.value = [];
    bulkRoms.value = [];
    health.value = null;
    if (permissions.isAdmin) void execute();
  },
);

function toggle(id: number, checked: boolean | null) {
  if (!canBulk.value || preparing.value) return;
  selected.value = checked
    ? [...new Set([...selected.value, id])]
    : selected.value.filter((value) => value !== id);
}

function selectAll() {
  if (!canBulk.value || preparing.value) return;
  selected.value = allSelected.value
    ? []
    : (bucket.value?.items ?? [])
        .map((game) => game.id)
        .slice(0, BULK_EDIT_LIMIT);
}

async function refresh() {
  selected.value = [];
  preparationError.value = false;
  await execute();
}

async function openBulk() {
  const userId = auth.user?.id;
  if (
    !canBulk.value ||
    preparing.value ||
    isLoading.value ||
    selected.value.length < 2 ||
    selected.value.length > BULK_EDIT_LIMIT ||
    userId === undefined
  )
    return;
  const ids = [...selected.value];
  preparing.value = true;
  preparationError.value = false;
  try {
    const { data } = await romApi.getRoms({
      romIds: ids,
      limit: ids.length,
      withTotal: false,
      withCharIndex: false,
      withRomIdIndex: false,
    });
    if (disposed || auth.user?.id !== userId || !canBulk.value) return;
    const returned = new Map(data.items.map((game) => [game.id, game]));
    if (ids.some((id) => !returned.has(id))) {
      preparationError.value = true;
      return;
    }
    bulkRoms.value = ids.flatMap((id) => {
      const game = returned.get(id);
      return game ? [game] : [];
    });
  } catch {
    if (!disposed && auth.user?.id === userId) preparationError.value = true;
  } finally {
    preparing.value = false;
  }
}

function closeBulk() {
  bulkRoms.value = [];
  void refresh();
}

function lockBulk() {
  const romIds = bulkRoms.value.map((game) => game.id);
  bulkRoms.value = [];
  emitter?.emit("showLockFieldsDialog", { romIds });
}
</script>

<template>
  <SettingsSection
    :title="t('settings.metadata-manager-title')"
    icon="mdi-database-edit-outline"
  >
    <div class="r-metadata-manager">
      <div class="r-metadata-manager__toolbar">
        <p>{{ t("settings.metadata-manager-intro") }}</p>
        <RButton
          variant="outlined"
          size="small"
          prepend-icon="mdi-refresh"
          :loading="isLoading"
          :disabled="preparing || isLoading"
          @click="refresh"
        >
          {{ t("settings.doctor-refresh") }}
        </RButton>
      </div>
      <div v-if="isLoading && !health" class="r-metadata-manager__loading">
        <RSpinner />
      </div>
      <p v-else-if="error || !health" role="status">
        {{ t("settings.doctor-unavailable") }}
      </p>
      <template v-else>
        <p>
          <strong>{{ health.total }}</strong> {{ t("settings.health-games") }}
        </p>
        <div class="r-metadata-manager__grid">
          <button
            v-for="category in categories"
            :key="category.id"
            type="button"
            class="r-metadata-manager__card"
            :class="{
              'r-metadata-manager__card--active': active === category.id,
            }"
            :aria-pressed="active === category.id"
            :disabled="preparing || isLoading || !health[category.id]"
            @click="active = category.id"
          >
            <RIcon :icon="category.icon" size="20" />
            <span>{{ t(category.label, 2) }}</span>
            <strong>{{
              health[category.id]?.count ?? t("settings.doctor-unavailable")
            }}</strong>
          </button>
        </div>
        <p>{{ t("settings.metadata-manager-hint") }}</p>
        <p v-if="!bucket" role="status">
          {{ t("settings.doctor-unavailable") }}
        </p>
        <p v-else-if="!bucket.items.length" role="status">
          {{ t("common.no-results") }}
        </p>
        <template v-else>
          <div v-if="canBulk" class="r-metadata-manager__toolbar">
            <RButton
              variant="text"
              size="small"
              :disabled="preparing || isLoading"
              @click="selectAll"
            >
              {{
                t(
                  allSelected
                    ? "gallery.selection-deselect-all"
                    : "gallery.selection-select-all",
                )
              }}
            </RButton>
            <span>{{
              t("gallery.selection-n-selected", { n: selected.length })
            }}</span>
            <RButton
              variant="outlined"
              size="small"
              prepend-icon="mdi-pencil-outline"
              :loading="preparing"
              :disabled="selected.length < 2 || preparing || isLoading"
              @click="openBulk"
            >
              {{ t("gallery.bulk-edit") }}
            </RButton>
          </div>
          <p v-if="preparationError" role="alert">
            {{ t("settings.metadata-manager-prepare-failed") }}
          </p>
          <ul class="r-metadata-manager__list">
            <li v-for="game in bucket.items" :key="game.id">
              <RCheckbox
                v-if="canBulk"
                :model-value="selected.includes(game.id)"
                :disabled="preparing || isLoading"
                :label="game.name"
                :subtitle="game.platform"
                @update:model-value="(checked) => toggle(game.id, checked)"
              />
              <div v-else class="r-metadata-manager__name">
                <strong>{{ game.name }}</strong>
                <span>{{ game.platform }}</span>
              </div>
              <RouterLink
                :to="{ name: ROUTES.ROM, params: { rom: game.id } }"
                class="r-metadata-manager__link"
                :aria-label="t('common.open-item', { name: game.name })"
              >
                {{ t("common.details") }}
                <RIcon icon="mdi-chevron-right" size="16" />
              </RouterLink>
            </li>
          </ul>
          <p v-if="bucket.count > bucket.items.length">
            {{
              t("settings.health-more", {
                n: bucket.count - bucket.items.length,
              })
            }}
          </p>
        </template>
      </template>
      <BulkEditDialog
        v-if="bulkRoms.length && canBulk"
        :roms="bulkRoms"
        @close="closeBulk"
        @lock="lockBulk"
      />
    </div>
  </SettingsSection>
</template>

<style scoped>
.r-metadata-manager {
  display: grid;
  gap: var(--r-space-3);
  padding: var(--r-space-4);
  min-width: 0;
}

.r-metadata-manager p {
  margin: 0;
  color: var(--r-color-fg-secondary);
}

.r-metadata-manager__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--r-space-2);
}

.r-metadata-manager__toolbar p {
  flex: 1 1 220px;
}

.r-metadata-manager__loading {
  display: grid;
  place-items: center;
  min-height: 100px;
}

.r-metadata-manager__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
  gap: var(--r-space-2);
}

.r-metadata-manager__card {
  display: grid;
  gap: var(--r-space-2);
  min-width: 0;
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  color: inherit;
  background: var(--r-color-bg-elevated);
  text-align: left;
  font: inherit;
  cursor: pointer;
  overflow-wrap: anywhere;
}

.r-metadata-manager__card--active {
  border-color: var(--r-color-brand-primary);
  background: var(--r-color-surface-hover);
}

.r-metadata-manager__card strong {
  font-size: var(--r-font-size-xl);
  font-variant-numeric: tabular-nums;
}

.r-metadata-manager__list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.r-metadata-manager__list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--r-space-2);
  padding: var(--r-space-2) 0;
  border-top: 1px solid var(--r-color-border);
  overflow-wrap: anywhere;
}

.r-metadata-manager__name {
  display: grid;
  min-width: 0;
}

.r-metadata-manager__name span {
  color: var(--r-color-fg-secondary);
}

.r-metadata-manager__link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: inherit;
  text-decoration: none;
}

html[data-bp~="xs"] .r-metadata-manager__grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

html[data-bp~="xs"] .r-metadata-manager__list li {
  flex-wrap: wrap;
}
</style>
