<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type {
  CheatCatalogEntrySchema,
  CheatCatalogPayload,
  CheatCatalogReview,
  CheatCatalogSchema,
} from "@/__generated__";
import { useClipboard } from "@/composables/useClipboard";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RSelect, RTextField } from "@/lib";
import cheatCatalog from "@/services/api/cheatCatalog";
import storeAuth from "@/stores/auth";
import CheatCatalogImportPanel from "./CheatCatalogImportPanel.vue";

const props = defineProps<{ romId: number }>();
const { t } = useI18n();
const auth = storeAuth();
const clipboard = useClipboard();
const snackbar = useSnackbar();
const canWrite = computed(
  () => auth.user?.oauth_scopes?.includes("roms.user.write") ?? false,
);
const canReview = computed(() => canWrite.value && auth.user?.role === "admin");
const catalog = ref<CheatCatalogSchema>({ files: [], entries: [] });
const fileId = ref<number | null>(null);
const draft = ref(false);
const title = ref("");
const code = ref("");
const category = ref("");
const source = ref("");
const format = ref<CheatCatalogPayload["format"]>("other");
const loading = ref(false);
const busy = ref(false);
const failed = ref(false);
let active = true;
onBeforeUnmount(() => {
  active = false;
});

const fileItems = computed(() =>
  catalog.value.files.map((file) => ({
    title: `${file.file_name} (${file.file_sha1.slice(0, 8)})`,
    value: file.id,
  })),
);
const selected = computed(() =>
  catalog.value.files.find((file) => file.id === fileId.value),
);
const formats = computed(() => [
  { title: t("rom.cheat-code"), value: "button-combination" },
  { title: "Game Genie", value: "game-genie" },
  { title: "GameShark", value: "gameshark" },
  { title: "Action Replay", value: "action-replay" },
  { title: "CodeBreaker", value: "codebreaker" },
  { title: t("rom.cheat-catalog-other"), value: "other" },
]);

async function load() {
  loading.value = true;
  failed.value = false;
  try {
    const { data } = await cheatCatalog.list(props.romId);
    if (active) catalog.value = data;
  } catch {
    if (active) failed.value = true;
  } finally {
    if (active) loading.value = false;
  }
}
onMounted(load);

function replace(entry: CheatCatalogEntrySchema) {
  catalog.value.entries = [
    ...catalog.value.entries.filter((item) => item.id !== entry.id),
    entry,
  ];
}

function start() {
  fileId.value = catalog.value.files[0]?.id ?? null;
  title.value = "";
  code.value = "";
  category.value = "";
  source.value = "";
  format.value = "other";
  draft.value = true;
}

const valid = computed(
  () =>
    selected.value &&
    title.value.trim() &&
    code.value.trim() &&
    source.value.trim(),
);

async function submit() {
  const file = selected.value;
  if (!active || !canWrite.value || !valid.value || !file || busy.value) return;
  busy.value = true;
  try {
    const { data } = await cheatCatalog.submit(props.romId, {
      file_id: file.id,
      file_sha1: file.file_sha1,
      title: title.value.trim(),
      code: code.value.trim(),
      category: category.value.trim(),
      source: source.value.trim(),
      format: format.value,
    });
    if (active) {
      replace(data);
      draft.value = false;
    }
  } catch {
    if (active) snackbar.error(t("common.unknown-error"));
  } finally {
    if (active) busy.value = false;
  }
}

async function review(
  entry: CheatCatalogEntrySchema,
  status: CheatCatalogReview["status"],
) {
  if (!active || !canReview.value || busy.value) return;
  busy.value = true;
  try {
    const { data } = await cheatCatalog.review(props.romId, entry.id, {
      status,
    });
    if (active) replace(data);
  } catch {
    if (active) snackbar.error(t("common.unknown-error"));
  } finally {
    if (active) busy.value = false;
  }
}
</script>

<template>
  <section class="r-cheat-catalog">
    <h3>{{ t("rom.cheat-catalog") }}</h3>
    <p>{{ t("rom.cheat-catalog-info") }}</p>
    <p v-if="loading" role="status">{{ t("common.loading-ellipsis") }}</p>
    <RButton v-else-if="failed" variant="outlined" @click="load">
      {{ t("common.try-again") }}
    </RButton>
    <p v-else-if="!catalog.files.length">
      {{ t("rom.cheat-catalog-no-file") }}
    </p>
    <template v-else>
      <CheatCatalogImportPanel
        v-if="canReview"
        :rom-id="romId"
        :files="catalog.files"
        @imported="load"
      />
      <RButton
        v-if="canWrite && !draft"
        variant="outlined"
        prepend-icon="mdi-plus"
        :disabled="busy"
        @click="start"
      >
        {{ t("rom.cheat-catalog-submit") }}
      </RButton>
      <div v-if="draft" class="r-cheat-catalog__entry">
        <RSelect
          v-model="fileId"
          :items="fileItems"
          :label="t('rom.cheat-catalog-file')"
        />
        <RTextField
          v-model="title"
          :label="t('common.name')"
          :maxlength="120"
        />
        <RTextField
          v-model="category"
          :label="t('rom.cheat-category')"
          :maxlength="80"
        />
        <RSelect
          v-model="format"
          :items="formats"
          :label="t('rom.cheat-version')"
        />
        <RTextField
          v-model="source"
          :label="t('rom.cheat-catalog-source')"
          :maxlength="255"
        />
        <RTextField
          v-model="code"
          :label="t('rom.cheat-code')"
          :maxlength="4096"
          multiline
          mono
        />
        <div class="r-cheat-catalog__actions">
          <RButton variant="text" :disabled="busy" @click="draft = false">
            {{ t("common.cancel") }}
          </RButton>
          <RButton
            color="primary"
            :loading="busy"
            :disabled="!valid || !canWrite"
            @click="submit"
          >
            {{ t("rom.cheat-catalog-submit") }}
          </RButton>
        </div>
      </div>
      <p v-if="!catalog.entries.length">{{ t("rom.cheat-catalog-empty") }}</p>
      <article
        v-for="entry in catalog.entries"
        :key="entry.id"
        class="r-cheat-catalog__entry"
      >
        <strong>{{ entry.title }}</strong>
        <span>{{ t(`rom.cheat-catalog-${entry.status}`) }}</span>
        <span>
          {{
            [
              entry.category,
              formats.find((item) => item.value === entry.format)?.title,
              entry.file_sha1.slice(0, 8),
            ]
              .filter(Boolean)
              .join(" · ")
          }}
        </span>
        <span>{{ t("rom.cheat-catalog-source") }}: {{ entry.source }}</span>
        <pre>{{ entry.code }}</pre>
        <div class="r-cheat-catalog__actions">
          <RButton
            v-if="entry.status === 'approved'"
            variant="text"
            prepend-icon="mdi-content-copy"
            @click="clipboard.copy(entry.code)"
          >
            {{ t("rom.cheat-copy") }}
          </RButton>
          <RButton
            v-if="canReview && entry.status !== 'approved'"
            variant="outlined"
            :disabled="busy"
            @click="review(entry, 'approved')"
          >
            {{ t("rom.cheat-catalog-approve") }}
          </RButton>
          <RButton
            v-if="canReview && entry.status !== 'rejected'"
            variant="outlined"
            :disabled="busy"
            @click="review(entry, 'rejected')"
          >
            {{ t("rom.cheat-catalog-reject") }}
          </RButton>
        </div>
      </article>
    </template>
  </section>
</template>

<style scoped>
.r-cheat-catalog,
.r-cheat-catalog__entry {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  padding: var(--r-space-4);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
  overflow-wrap: anywhere;
}
.r-cheat-catalog h3,
.r-cheat-catalog p,
.r-cheat-catalog pre {
  margin: 0;
}
.r-cheat-catalog p,
.r-cheat-catalog__entry span {
  color: var(--r-color-fg-secondary);
}
.r-cheat-catalog pre {
  white-space: pre-wrap;
  user-select: text;
}
.r-cheat-catalog__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--r-space-2);
}
</style>
