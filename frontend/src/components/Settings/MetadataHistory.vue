<script setup lang="ts">
// MetadataHistory (rommking): recent changes to games' own metadata, from
// the editor, the bulk editor, suggestions and imports, with Undo. Undo
// is refused when the game changed again since, so nothing newer is lost.
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RIcon, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import metadataApi, {
  type MetadataChange,
} from "@/services/api/metadataManager";
import { metadataFieldLabel, metadataValueText } from "@/utils/metadataFields";
import { toError } from "@/utils/toError";

const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const snackbar = useSnackbar();

const items = ref<MetadataChange[]>([]);
const loading = ref(false);
const failed = ref(false);
const undoing = ref<number | null>(null);

const SOURCE_ICONS: Record<MetadataChange["source"], string> = {
  edit: "mdi-pencil-outline",
  undo: "mdi-undo",
  suggestion: "mdi-lightbulb-on-outline",
  import: "mdi-file-import-outline",
};

async function load() {
  loading.value = true;
  failed.value = false;
  try {
    items.value = await metadataApi.history();
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
onMounted(() => void load());
defineExpose({ load });

function when(change: MetadataChange) {
  return change.occurred_at
    ? new Date(change.occurred_at).toLocaleString()
    : "";
}

async function undo(change: MetadataChange) {
  if (undoing.value !== null) return;
  undoing.value = change.id;
  try {
    await metadataApi.undo(change.id);
    snackbar.success(t("settings.metadata-history-undo-done"));
    emit("changed");
    await load();
  } catch (e) {
    snackbar.error(toError(e).message);
  } finally {
    undoing.value = null;
  }
}
</script>

<template>
  <div class="r-metadata-tools__panel">
    <div class="r-metadata-tools__toolbar">
      <p>{{ t("settings.metadata-history-intro") }}</p>
      <RButton
        variant="outlined"
        size="small"
        prepend-icon="mdi-refresh"
        :loading="loading"
        @click="load"
      >
        {{ t("settings.doctor-refresh") }}
      </RButton>
    </div>
    <div v-if="loading && !items.length" class="r-metadata-tools__loading">
      <RSpinner />
    </div>
    <p v-else-if="failed" role="status">
      {{ t("settings.doctor-unavailable") }}
    </p>
    <p v-else-if="!items.length" role="status">
      {{ t("settings.metadata-history-empty") }}
    </p>
    <ul v-else class="r-metadata-tools__list">
      <li v-for="change in items" :key="change.id">
        <div class="r-metadata-tools__detail">
          <RouterLink
            v-if="change.rom_id"
            :to="{ name: ROUTES.ROM, params: { rom: change.rom_id } }"
            class="r-metadata-tools__game"
          >
            {{ change.rom_name ?? `#${change.rom_id}` }}
          </RouterLink>
          <span>
            <RIcon :icon="SOURCE_ICONS[change.source]" size="14" />
            {{ t(`settings.metadata-history-source-${change.source}`) }}
            <template v-if="change.actor_name">
              · {{ change.actor_name }}</template
            >
            · {{ when(change) }}
          </span>
          <p v-if="change.truncated" class="r-metadata-tools__change">
            {{ t("settings.metadata-history-too-large") }}
          </p>
          <template v-else>
            <p
              v-for="field in change.fields"
              :key="field"
              class="r-metadata-tools__change"
            >
              <strong>{{ metadataFieldLabel(field, t) }}:</strong>
              <s>{{ metadataValueText(field, change.before?.[field], t) }}</s>
              <RIcon icon="mdi-arrow-right" size="14" />
              {{ metadataValueText(field, change.after?.[field], t) }}
            </p>
          </template>
        </div>
        <div class="r-metadata-tools__actions">
          <span v-if="change.undone" class="r-metadata-tools__tag">
            {{ t("settings.metadata-history-undone") }}
          </span>
          <RButton
            v-else-if="!change.truncated && change.source !== 'undo'"
            variant="outlined"
            size="small"
            prepend-icon="mdi-undo"
            :loading="undoing === change.id"
            :disabled="undoing !== null"
            @click="undo(change)"
          >
            {{ t("settings.metadata-history-undo") }}
          </RButton>
        </div>
      </li>
    </ul>
    <p>{{ t("settings.metadata-history-kept") }}</p>
  </div>
</template>
