<script setup lang="ts">
// MetadataBackup (rommking): export every game's own metadata to a file and
// import such a file back, here or on another RomKing server. An import is
// always previewed first; applying it goes through the history, so each
// game can be undone.
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { useConfirm } from "@/composables/useConfirm";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RIcon } from "@/lib";
import metadataApi, {
  type ImportResult,
  type MetadataBackup,
} from "@/services/api/metadataManager";
import { metadataFieldLabel } from "@/utils/metadataFields";
import { toError } from "@/utils/toError";

const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const snackbar = useSnackbar();
const confirm = useConfirm();

const exporting = ref(false);
const reading = ref(false);
const applying = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
const backup = ref<MetadataBackup | null>(null);
const fileName = ref("");
const preview = ref<ImportResult | null>(null);

async function exportFile() {
  exporting.value = true;
  try {
    const data = await metadataApi.exportBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `romking-metadata-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    snackbar.success(
      t("settings.metadata-backup-exported", { n: data.games.length }),
    );
  } catch (e) {
    snackbar.error(toError(e).message);
  } finally {
    exporting.value = false;
  }
}

function isBackup(value: unknown): value is MetadataBackup {
  const data = value as MetadataBackup | null;
  return (
    !!data &&
    data.format === "romking-metadata" &&
    typeof data.version === "number" &&
    Array.isArray(data.games)
  );
}

async function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  reading.value = true;
  preview.value = null;
  backup.value = null;
  try {
    const parsed: unknown = JSON.parse(await file.text());
    if (!isBackup(parsed)) throw Error(t("settings.metadata-backup-invalid"));
    backup.value = parsed;
    fileName.value = file.name;
    preview.value = await metadataApi.importBackup(parsed, false);
  } catch (e) {
    snackbar.error(
      e instanceof SyntaxError
        ? t("settings.metadata-backup-invalid")
        : toError(e).message,
    );
  } finally {
    reading.value = false;
  }
}

async function applyImport() {
  if (!backup.value || !preview.value?.changed || applying.value) return;
  const ok = await confirm({
    title: t("settings.metadata-backup-apply"),
    body: t("settings.metadata-backup-confirm", { n: preview.value.changed }),
    confirmText: t("settings.metadata-backup-apply"),
  });
  if (!ok) return;
  applying.value = true;
  try {
    const result = await metadataApi.importBackup(backup.value, true);
    snackbar.success(
      t("settings.metadata-backup-applied", { n: result.applied }),
    );
    emit("changed");
    backup.value = null;
    preview.value = null;
  } catch (e) {
    snackbar.error(toError(e).message);
  } finally {
    applying.value = false;
  }
}

function cancel() {
  backup.value = null;
  preview.value = null;
}
</script>

<template>
  <div class="r-metadata-tools__panel">
    <p>{{ t("settings.metadata-backup-intro") }}</p>
    <div class="r-metadata-tools__toolbar">
      <RButton
        variant="outlined"
        size="small"
        prepend-icon="mdi-file-export-outline"
        :loading="exporting"
        @click="exportFile"
      >
        {{ t("settings.metadata-backup-export") }}
      </RButton>
      <RButton
        variant="outlined"
        size="small"
        prepend-icon="mdi-file-import-outline"
        :loading="reading"
        :disabled="applying"
        @click="fileInput?.click()"
      >
        {{ t("settings.metadata-backup-import") }}
      </RButton>
      <input
        ref="fileInput"
        type="file"
        accept="application/json,.json"
        :aria-label="t('settings.metadata-backup-import')"
        hidden
        @change="chooseFile"
      />
    </div>
    <template v-if="preview">
      <p role="status">
        <RIcon icon="mdi-file-document-outline" size="16" />
        {{ fileName }}:
        {{
          t("settings.metadata-backup-preview", {
            changed: preview.changed,
            unchanged: preview.unchanged,
            unmatched: preview.unmatched,
          })
        }}
      </p>
      <ul v-if="preview.items.length" class="r-metadata-tools__list">
        <li v-for="item in preview.items" :key="item.id">
          <div class="r-metadata-tools__detail">
            <strong>{{ item.name }}</strong>
            <span>
              {{ item.platform }} ·
              {{ item.fields.map((f) => metadataFieldLabel(f, t)).join(", ") }}
            </span>
          </div>
        </li>
      </ul>
      <p v-if="preview.unmatched_names.length">
        {{ t("settings.metadata-backup-not-found") }}
        {{ preview.unmatched_names.join(", ") }}
      </p>
      <div class="r-metadata-tools__toolbar">
        <RButton
          variant="flat"
          color="primary"
          size="small"
          prepend-icon="mdi-check"
          :loading="applying"
          :disabled="!preview.changed"
          @click="applyImport"
        >
          {{ t("settings.metadata-backup-apply") }}
        </RButton>
        <RButton
          variant="text"
          size="small"
          :disabled="applying"
          @click="cancel"
        >
          {{ t("common.cancel") }}
        </RButton>
      </div>
    </template>
  </div>
</template>
