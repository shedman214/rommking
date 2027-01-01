<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useBreakpoint } from "@/composables/useBreakpoint";
import { useClipboard } from "@/composables/useClipboard";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RChip, RDialog, RIcon, RSelect, RTextField } from "@/lib";
import { ROUTES } from "@/plugins/router";
import collectionApi from "@/services/api/collection";
import storeAuth from "@/stores/auth";
import storeCollections, { type SmartCollection } from "@/stores/collections";
import storePlatforms, { type Platform } from "@/stores/platforms";
import { toBrowserLocale } from "@/utils";
import {
  summarizeSmartFilterCriteria,
  type SmartFilterCriteria,
} from "@/utils/smartCollectionCriteria";
import {
  exportSmartPreset,
  importSmartPreset,
} from "@/utils/smartCollectionPreset";

const show = defineModel<boolean>({ required: true });
const { t, locale } = useI18n();
const clipboard = useClipboard();
const { mdAndUp } = useBreakpoint();
const auth = storeAuth();
const collections = storeCollections();
const platformStore = storePlatforms();
const router = useRouter();
const snackbar = useSnackbar();
const options = ref<SmartCollection[]>([]);
const platforms = ref<Platform[]>([]);
const selection = ref("");
const recipe = ref("");
const name = ref("");
const loading = ref(false);
const ready = ref(false);
const saving = ref(false);
const failed = ref(false);
let generation = 0;
const items = computed(() =>
  options.value.map((c) => ({ title: c.name, value: String(c.id) })),
);
const parsed = computed(() => {
  if (!ready.value || !recipe.value.trim()) return null;
  try {
    return importSmartPreset(recipe.value, platforms.value);
  } catch {
    return null;
  }
});
// Recipe rules the shared summary has no label for.
const EXTRA_RULES: Record<string, string> = {
  group_by_meta_id: "collection.preset-rule-group",
  hltb_main_max_hours: "collection.preset-rule-hltb-max",
  last_played: "collection.preset-rule-played",
  metadata_only: "collection.preset-rule-metadata-only",
  statuses: "collection.preset-rule-status",
};
// Readable rules for the recipe being imported. Rules the shared summary
// does not know are still listed (key and value) so nothing is hidden.
const summary = computed(() => {
  const criteria = parsed.value?.filter_criteria;
  if (!criteria) return [];
  const rows = summarizeSmartFilterCriteria(
    criteria as SmartFilterCriteria,
    t,
    (id) => platforms.value.find((p) => p.id === id)?.display_name ?? null,
    toBrowserLocale(locale.value),
  ).map((row) => ({ ...row, values: row.values ?? [] }));
  const shown = new Set(rows.map((row) => row.key));
  for (const [key, value] of Object.entries(criteria)) {
    if (shown.has(key) || key.endsWith("_logic")) continue;
    const labelKey = EXTRA_RULES[key];
    let values: string[] = [];
    if (value === false) values = [t("collection.preset-rule-no")];
    else if (Array.isArray(value)) values = value.map(String);
    else if (value !== true) values = [String(value)];
    rows.push({
      key,
      icon: "mdi-filter-outline",
      label: labelKey ? t(labelKey) : key.replace(/_/g, " "),
      values,
      logic: undefined,
    });
  }
  return rows;
});
async function copyRecipe() {
  if (!recipe.value.trim()) return;
  await clipboard.copy(recipe.value, {
    successMessage: t("common.clipboard-copied", {
      label: t("collection.preset-json"),
    }),
  });
}
watch(parsed, (next) => {
  name.value = next?.name ?? "";
});
watch([show, () => auth.user?.id], async ([open, user], previous) => {
  const token = ++generation;
  options.value = [];
  platforms.value = [];
  selection.value = "";
  recipe.value = "";
  ready.value = false;
  failed.value = false;
  loading.value = false;
  saving.value = false;
  if (!open || user == null) return;
  if (previous && previous[0] && previous[1] !== user) {
    show.value = false;
    return;
  }
  loading.value = true;
  try {
    const [{ data }, list] = await Promise.all([
      collectionApi.getSmartCollections(),
      platformStore.fetchPlatforms({ force: true }),
    ]);
    if (generation !== token) return;
    options.value = data.filter((c) => c.is_public || c.user_id === user);
    platforms.value = list;
    ready.value = true;
  } catch {
    if (generation === token) failed.value = true;
  } finally {
    if (generation === token) loading.value = false;
  }
});
function makeRecipe() {
  failed.value = false;
  recipe.value = "";
  const item = options.value.find((c) => String(c.id) === selection.value);
  if (!item) return;
  try {
    recipe.value = exportSmartPreset(
      item.name,
      item.filter_criteria,
      platforms.value,
    );
  } catch {
    failed.value = true;
  }
}
async function create() {
  const preset = parsed.value;
  const trimmed = name.value.trim();
  if (
    !preset ||
    !trimmed ||
    trimmed.length > 400 ||
    saving.value ||
    !auth.scopes.includes("collections.write")
  )
    return;
  const token = generation;
  saving.value = true;
  try {
    const collection = await collectionApi.createSmartCollection({
      smartCollection: {
        name: trimmed,
        filter_criteria: preset.filter_criteria,
        is_public: false,
      },
    });
    if (generation !== token) return;
    collections.addSmartCollection(collection);
    snackbar.success(t("collection.smart-created"));
    show.value = false;
    void router.push({
      name: ROUTES.SMART_COLLECTION,
      params: { collection: collection.id },
    });
  } catch {
    if (generation === token)
      snackbar.error(t("collection.smart-create-failed"));
  } finally {
    if (generation === token) saving.value = false;
  }
}
</script>

<template>
  <RDialog
    v-model="show"
    icon="mdi-bookmark-multiple-outline"
    :width="mdAndUp ? 620 : '95vw'"
    cancelable
    :cancel-disabled="saving"
  >
    <template #header>{{ t("collection.preset-title") }}</template>
    <template #content>
      <div class="r-preset">
        <p>{{ t("collection.preset-help") }}</p>
        <RSelect
          v-model="selection"
          :items="items"
          :label="t('collection.kind-smart')"
          prefix-label="stacked"
          hide-details
          :disabled="loading || saving || !ready"
        />
        <div class="r-preset__actions">
          <RButton
            variant="outlined"
            prepend-icon="mdi-code-json"
            :disabled="!selection || !ready || saving"
            @click="makeRecipe"
            >{{ t("collection.preset-export") }}</RButton
          >
          <RButton
            variant="outlined"
            prepend-icon="mdi-content-copy"
            :disabled="!recipe.trim() || !clipboard.isSupported"
            @click="copyRecipe"
            >{{ t("collection.preset-copy") }}</RButton
          >
        </div>
        <RTextField
          v-model="recipe"
          :label="t('collection.preset-json')"
          prefix-label="stacked"
          multiline
          :rows="6"
          :disabled="loading || saving || !ready"
          hide-details
        />
        <p v-if="failed || (recipe.trim() && !parsed)" role="alert">
          {{ t("collection.preset-invalid") }}
        </p>
        <template v-if="parsed">
          <RTextField
            v-model="name"
            :label="t('collection.name')"
            prefix-label="stacked"
            hide-details
            :disabled="saving"
          />
          <p>
            {{ t("common.private") }} · {{ t("collection.current-filters") }}
          </p>
          <ul
            class="r-preset__rules"
            :aria-label="t('collection.preset-rules')"
          >
            <li v-for="row in summary" :key="row.key">
              <span class="r-preset__rule">
                <RIcon :icon="row.icon" size="14" />
                <span>{{ row.label }}</span>
                <span v-if="row.logic" class="r-preset__logic">{{
                  row.logic
                }}</span>
              </span>
              <span v-if="row.values.length" class="r-preset__values">
                <RChip
                  v-for="(value, i) in row.values"
                  :key="`${row.key}-${i}`"
                  size="x-small"
                  variant="translucent"
                  >{{ value }}</RChip
                >
              </span>
            </li>
          </ul>
        </template>
      </div>
    </template>
    <template #footer>
      <RButton
        variant="flat"
        color="primary"
        prepend-icon="mdi-bookmark-plus-outline"
        :disabled="
          !parsed || !name.trim() || name.trim().length > 400 || saving
        "
        :loading="saving"
        @click="create"
        >{{ t("common.create") }}</RButton
      >
    </template>
  </RDialog>
</template>

<style scoped>
.r-preset {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-3);
  min-width: 0;
}
.r-preset__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--r-space-2);
}
.r-preset__rules {
  list-style: none;
  margin: 0;
  padding: var(--r-space-3);
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  max-height: 16rem;
  overflow: auto;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  background: var(--r-color-bg-elevated);
}
.r-preset__rules li {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.r-preset__rule {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-sm);
  font-weight: var(--r-font-weight-semibold);
}
.r-preset__logic {
  font-size: 11px;
  text-transform: uppercase;
  color: var(--r-color-brand-primary);
}
.r-preset__values {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-left: 20px;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
