<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useCan } from "@/composables/useCan";
import { useRomSync } from "@/composables/useRomSync";
import { RButton, RComboboxField, RDialog, RSelect } from "@/lib";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import storeCollections from "@/stores/collections";
import storeGalleryRoms from "@/stores/galleryRoms";
import storeGallerySelection from "@/stores/gallerySelection";
import type { SimpleRom } from "@/stores/roms";
import { AGE_RATING_ITEMS } from "@/utils/ageRatingItems";
import { RELEASE_TYPES, releaseTypeLabel } from "@/utils/releaseTypes";
import { settleWithLimit } from "@/utils/settleWithLimit";
import {
  BULK_FIELDS,
  BULK_EDIT_LIMIT,
  planBulkMetadata,
  previewStillCurrent,
  sharedValues,
  validEdits,
  type BulkEdits,
  type BulkField,
  type BulkOperation,
} from "./bulkMetadata";

const props = defineProps<{ roms: readonly SimpleRom[] }>();
const emit = defineEmits<{ close: []; lock: [] }>();
const { t } = useI18n();
const auth = storeAuth();
const gallery = storeGalleryRoms();
const collections = storeCollections();
const selection = storeGallerySelection();
const { syncCachedRom } = useRomSync();
const canEdit = useCan("rom.edit");
const userId = auth.user?.id;
const show = ref(true);
const edits = ref<BulkEdits>({});
const preview = ref(false);
const saving = ref(false);
const result = ref<{ saved: number; total: number; failed: string[] } | null>(
  null,
);
let disposed = false;
onBeforeUnmount(() => (disposed = true));

watch(show, (value) => {
  if (!value) emit("close");
});
watch(
  () => auth.user?.id,
  (id) => {
    if (id !== userId) show.value = false;
  },
);

const operations = computed<{ title: string; value: BulkOperation }[]>(() => [
  { title: t("gallery.bulk-edit-keep"), value: "keep" },
  { title: t("common.add"), value: "add" },
  { title: t("common.remove"), value: "remove" },
  { title: t("gallery.bulk-edit-replace"), value: "replace" },
]);
const releaseTypes = computed(() =>
  RELEASE_TYPES.map((value) => ({ title: releaseTypeLabel(value, t), value })),
);
const ageRatings = AGE_RATING_ITEMS.map((title) => ({
  title,
  value: title.replace(" - ", ":"),
}));

function label(field: BulkField) {
  const key = BULK_FIELDS.find((item) => item.id === field)?.label ?? "";
  return t(key, 2);
}

function displayValues(field: BulkField, values: readonly string[]) {
  if (!values.length) return t("gallery.bulk-edit-automatic");
  return values
    .map((value) =>
      field === "release_types" ? releaseTypeLabel(value, t) : value,
    )
    .join(", ");
}

const rows = computed(() =>
  BULK_FIELDS.map(({ id }) => ({
    id,
    current: sharedValues(props.roms, id),
  })),
);

function setOperation(field: BulkField, operation: BulkOperation | null) {
  // Every operation starts empty. Replacement never copies a mixed value.
  edits.value[field] = { operation: operation ?? "keep", values: [] };
}

function setValues(field: BulkField, values: string[] | null) {
  const edit = edits.value[field];
  if (edit) edit.values = values ?? [];
}

const plans = computed(() =>
  props.roms
    .map((rom) => planBulkMetadata(rom, edits.value))
    .filter((plan) => plan.changes.length),
);
const canPreview = computed(
  () =>
    canEdit.value &&
    props.roms.length > 1 &&
    props.roms.length <= BULK_EDIT_LIMIT &&
    validEdits(edits.value) &&
    plans.value.length > 0,
);

function accountValid() {
  return (
    !disposed &&
    userId !== undefined &&
    auth.user?.id === userId &&
    canEdit.value
  );
}

async function save() {
  if (!accountValid() || !preview.value || !canPreview.value || saving.value)
    return;
  const snapshot = plans.value;
  const requestedEdits = JSON.parse(JSON.stringify(edits.value)) as BulkEdits;
  const epoch = selection.epoch;
  saving.value = true;
  try {
    const results = await settleWithLimit(snapshot, 4, async (plan) => {
      if (!accountValid()) throw Error("Account changed");
      const { data: current } = await romApi.getRomSimple({
        romId: plan.rom.id,
      });
      if (!accountValid() || !previewStillCurrent(plan, current)) {
        throw Error("Metadata changed");
      }
      const fresh = planBulkMetadata(current, requestedEdits);
      const { data } = await romApi.updateManualMetadata(
        current.id,
        fresh.metadata,
      );
      return data;
    });
    if (!accountValid()) return;
    const saved: SimpleRom[] = [];
    const failed: string[] = [];
    results.forEach((entry, index) => {
      if (entry.status === "fulfilled") {
        saved.push(entry.value);
        syncCachedRom(entry.value);
      } else {
        const rom = snapshot[index]!.rom;
        failed.push(rom.name || rom.fs_name);
      }
    });
    if (saved.length) {
      if (selection.epoch === epoch) {
        selection.selectMany(
          saved.filter((rom) => selection.isSelected(rom.id)),
        );
      }
      gallery.filterValuesStale = true;
      if (gallery.onGalleryView) {
        gallery.invalidateWindows();
        void gallery.fetchInitialMetadata();
      }
      await Promise.allSettled([
        collections.fetchSmartCollections(),
        collections.refreshVirtualCollections(),
      ]);
    }
    if (accountValid()) {
      result.value = { saved: saved.length, total: snapshot.length, failed };
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <RDialog
    v-model="show"
    width="760"
    scroll-content
    icon="mdi-pencil-outline"
    cancelable
    :cancel-disabled="saving"
    :persistent="saving"
  >
    <template #header>
      {{ t("gallery.bulk-edit") }}
      <span class="r-bulk-edit__count">
        {{ t("gallery.selection-n-selected", { n: roms.length }) }}
      </span>
    </template>
    <template #content>
      <div v-if="result" class="r-bulk-edit" role="status">
        <strong>{{
          t("gallery.bulk-edit-result", {
            n: result.saved,
            total: result.total,
          })
        }}</strong>
        <template v-if="result.failed.length">
          <p>{{ t("gallery.bulk-edit-failed") }}</p>
          <ul>
            <li v-for="(name, i) in result.failed" :key="i">{{ name }}</li>
          </ul>
        </template>
      </div>
      <div v-else-if="preview" class="r-bulk-edit">
        <p>{{ t("gallery.bulk-edit-preview-count", { n: plans.length }) }}</p>
        <div
          v-for="plan in plans"
          :key="plan.rom.id"
          class="r-bulk-edit__field"
        >
          <strong>{{ plan.rom.name || plan.rom.fs_name }}</strong>
          <div
            v-for="change in plan.changes"
            :key="change.field"
            class="r-bulk-edit__change"
          >
            <span>{{ label(change.field) }}</span>
            <s>{{ displayValues(change.field, change.before) }}</s>
            <strong>{{ displayValues(change.field, change.after) }}</strong>
          </div>
        </div>
      </div>
      <div v-else class="r-bulk-edit">
        <p>{{ t("gallery.bulk-edit-hint") }}</p>
        <div v-for="row in rows" :key="row.id" class="r-bulk-edit__field">
          <div class="r-bulk-edit__heading">
            <strong>{{ label(row.id) }}</strong>
            <span class="r-bulk-edit__current">
              {{
                row.current === null
                  ? t("gallery.bulk-edit-mixed")
                  : displayValues(row.id, row.current)
              }}
            </span>
          </div>
          <RSelect
            :model-value="edits[row.id]?.operation ?? 'keep'"
            :items="operations"
            :label="label(row.id)"
            variant="outlined"
            hide-details
            @update:model-value="(value) => setOperation(row.id, value)"
          />
          <template v-if="edits[row.id] && edits[row.id]?.operation !== 'keep'">
            <RSelect
              v-if="row.id === 'release_types' || row.id === 'age_ratings'"
              :model-value="edits[row.id]?.values ?? []"
              :items="row.id === 'release_types' ? releaseTypes : ageRatings"
              :label="label(row.id)"
              variant="outlined"
              multiple
              chips
              closable-chips
              clearable
              hide-details
              @update:model-value="(value) => setValues(row.id, value)"
            />
            <RComboboxField
              v-else
              :model-value="edits[row.id]?.values ?? []"
              :label="label(row.id)"
              prefix-label="stacked"
              variant="outlined"
              clearable
              @update:model-value="(value) => setValues(row.id, value)"
            />
          </template>
        </div>
      </div>
    </template>
    <template #footer-start>
      <RButton
        v-if="!preview && !result"
        variant="text"
        prepend-icon="mdi-lock-outline"
        :disabled="validEdits(edits)"
        @click="emit('lock')"
      >
        {{ t("rom.lock-fields") }}
      </RButton>
      <RButton
        v-else-if="preview && !result"
        variant="text"
        :disabled="saving"
        @click="preview = false"
      >
        {{ t("common.back") }}
      </RButton>
    </template>
    <template #footer>
      <RButton v-if="result" color="primary" @click="show = false">
        {{ t("common.close") }}
      </RButton>
      <RButton
        v-else-if="preview"
        color="primary"
        :loading="saving"
        :disabled="saving || !canPreview"
        @click="save"
      >
        {{ t("common.apply") }}
      </RButton>
      <RButton
        v-else
        color="primary"
        :disabled="!canPreview"
        @click="preview = true"
      >
        {{ t("gallery.bulk-edit-preview") }}
      </RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.r-bulk-edit {
  display: grid;
  gap: var(--r-space-3);
  min-width: 0;
}

.r-bulk-edit__field {
  display: grid;
  gap: var(--r-space-2);
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
}

.r-bulk-edit__heading {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--r-space-1);
}

.r-bulk-edit__current,
.r-bulk-edit__count,
.r-bulk-edit__change s {
  color: var(--r-color-fg-secondary);
  overflow-wrap: anywhere;
}

.r-bulk-edit__count {
  margin-inline-start: var(--r-space-2);
}

.r-bulk-edit__change {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--r-space-2);
  overflow-wrap: anywhere;
}

html[data-bp~="xs"] .r-bulk-edit__change {
  grid-template-columns: 1fr;
  gap: var(--r-space-1);
}
</style>
