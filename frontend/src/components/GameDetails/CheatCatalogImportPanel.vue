<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type {
  CheatCatalogFileSchema,
  CheatCatalogImportPayload,
} from "@/__generated__";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RCheckbox, RTextField } from "@/lib";
import cheatCatalog from "@/services/api/cheatCatalog";

const props = defineProps<{
  romId: number;
  files: CheatCatalogFileSchema[];
}>();
const emit = defineEmits<{ imported: [] }>();
const { t } = useI18n();
const snackbar = useSnackbar();
const opened = ref(false);
const input = ref("");
const confirmed = ref(false);
const busy = ref(false);
let active = true;
onBeforeUnmount(() => {
  active = false;
});
watch(input, () => {
  confirmed.value = false;
});

type Manifest = Omit<
  CheatCatalogImportPayload,
  "file_id" | "attribution_confirmed"
>;

const licenses = ["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0"];
const formats = [
  "button-combination",
  "game-genie",
  "gameshark",
  "action-replay",
  "codebreaker",
  "other",
];
const manifest = computed<Manifest | null>(() => {
  try {
    const data = JSON.parse(input.value) as Partial<Manifest> | null;
    if (
      !data ||
      typeof data.file_sha1 !== "string" ||
      !/^[0-9a-f]{40}$/.test(data.file_sha1) ||
      typeof data.source !== "string" ||
      !data.source.trim() ||
      data.source.length > 220 ||
      !data.license ||
      !licenses.includes(data.license) ||
      !Array.isArray(data.entries) ||
      !data.entries.length ||
      data.entries.length > 50 ||
      !data.entries.every(
        (item) =>
          item &&
          typeof item.title === "string" &&
          !!item.title.trim() &&
          item.title.length <= 120 &&
          typeof item.code === "string" &&
          !!item.code.trim() &&
          item.code.length <= 4096 &&
          (item.category === undefined ||
            (typeof item.category === "string" &&
              item.category.length <= 80)) &&
          formats.includes(item.format),
      )
    ) {
      return null;
    }
    return {
      file_sha1: data.file_sha1,
      source: data.source,
      license: data.license,
      entries: data.entries,
    };
  } catch {
    return null;
  }
});
const matchingFile = computed(() =>
  props.files.find((file) => file.file_sha1 === manifest.value?.file_sha1),
);

async function runImport() {
  const value = manifest.value;
  const file = matchingFile.value;
  if (!active || busy.value || !confirmed.value || !value || !file) return;
  busy.value = true;
  try {
    const { data } = await cheatCatalog.importBatch(props.romId, {
      ...value,
      file_id: file.id,
      attribution_confirmed: true,
    });
    if (active) {
      snackbar.success(
        t("rom.cheat-import-result", {
          imported: data.imported,
          skipped: data.skipped,
        }),
      );
      input.value = "";
      opened.value = false;
      emit("imported");
    }
  } catch {
    if (active) snackbar.error(t("common.unknown-error"));
  } finally {
    if (active) busy.value = false;
  }
}
</script>

<template>
  <RButton
    v-if="!opened"
    variant="outlined"
    prepend-icon="mdi-file-import-outline"
    :disabled="!files.length"
    @click="opened = true"
  >
    {{ t("rom.cheat-import") }}
  </RButton>
  <div v-else class="r-cheat-import">
    <p>{{ t("rom.cheat-import-info") }}</p>
    <RTextField
      v-model="input"
      :label="t('rom.cheat-import-json')"
      :maxlength="250000"
      multiline
      mono
      :disabled="busy"
    />
    <p v-if="input && !manifest" role="alert">
      {{ t("rom.cheat-import-invalid") }}
    </p>
    <p v-else-if="manifest && !matchingFile" role="alert">
      {{ t("rom.cheat-import-mismatch") }}
    </p>
    <template v-if="manifest && matchingFile">
      <strong>{{ matchingFile.file_name }}</strong>
      <span>{{ manifest.file_sha1 }}</span>
      <span>{{ manifest.license }} · {{ manifest.source }}</span>
      <ul>
        <li v-for="(entry, i) in manifest.entries" :key="i">
          {{ entry.title }}
        </li>
      </ul>
      <RCheckbox
        v-model="confirmed"
        :label="t('rom.cheat-import-confirm')"
        :disabled="busy"
      />
    </template>
    <div class="r-cheat-import__actions">
      <RButton variant="text" :disabled="busy" @click="opened = false">
        {{ t("common.cancel") }}
      </RButton>
      <RButton
        color="primary"
        :loading="busy"
        :disabled="!manifest || !matchingFile || !confirmed"
        @click="runImport"
      >
        {{ t("rom.cheat-import") }}
      </RButton>
    </div>
  </div>
</template>

<style scoped>
.r-cheat-import {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  overflow-wrap: anywhere;
}
.r-cheat-import p {
  margin: 0;
  color: var(--r-color-fg-secondary);
}
.r-cheat-import ul {
  margin: 0;
  padding-inline-start: var(--r-space-5);
}
.r-cheat-import__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--r-space-2);
}
</style>
