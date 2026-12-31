<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useBreakpoint } from "@/composables/useBreakpoint";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RDialog, RSelect, RTextField } from "@/lib";
import { ROUTES } from "@/plugins/router";
import collectionApi from "@/services/api/collection";
import storeAuth from "@/stores/auth";
import storeCollections, { type SmartCollection } from "@/stores/collections";
import storePlatforms, { type Platform } from "@/stores/platforms";
import {
  exportSmartPreset,
  importSmartPreset,
} from "@/utils/smartCollectionPreset";

const show = defineModel<boolean>({ required: true });
const { t } = useI18n();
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
        <RButton
          variant="outlined"
          prepend-icon="mdi-code-json"
          :disabled="!selection || !ready || saving"
          @click="makeRecipe"
          >{{ t("collection.preset-export") }}</RButton
        >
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
          <pre class="r-preset__preview">{{
            JSON.stringify(parsed.filter_criteria, null, 2)
          }}</pre>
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
.r-preset__preview {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 12rem;
  overflow: auto;
}
</style>
