<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { CheatCodePayload } from "@/__generated__";
import { RButton, RCheckbox, RDropzone, RSwitch, RTextField } from "@/lib";
import {
  CHEAT_PROVIDERS,
  MAX_CHEAT_FILE_BYTES,
  parseCheatFile,
  parseCheatPaste,
  pastedSource,
  providerSearch,
  sourceLink,
  type ImportedCheat,
} from "./cheatFinder";

const props = defineProps<{
  game: string;
  platform: string;
  region: string;
  disabled: boolean;
  existingCodes: string[];
  /** Whether saved cheats start public (the account's sharing choice). */
  publicDefault?: boolean;
}>();
const emit = defineEmits<{ save: [entries: CheatCodePayload[]] }>();
const { t } = useI18n();
const link = ref("");
const validLink = computed(() => sourceLink(link.value));
const candidates = ref<ImportedCheat[]>([]);
const selection = ref<string[]>([]);
const version = ref("");
const confirmed = ref(false);
const invalid = ref(false);
const pasteInvalid = ref(false);
const reading = ref(false);
const fileName = ref("");
const isPublic = ref(props.publicDefault ?? false);
// Set once a cheat page was opened from the link field, to point at the paste box.
const opened = ref(false);
const pasteBox = ref<HTMLElement | null>(null);
const available = computed(() =>
  candidates.value.filter((entry) => !props.existingCodes.includes(entry.code)),
);
const selected = computed(() =>
  available.value.filter((entry) => selection.value.includes(entry.code)),
);

async function pick(files: File[]) {
  const file = files[0];
  if (!file || props.disabled || reading.value) return;
  reading.value = true;
  invalid.value = false;
  pasteInvalid.value = false;
  candidates.value = [];
  selection.value = [];
  confirmed.value = false;
  fileName.value = file.name;
  try {
    if (file.size > MAX_CHEAT_FILE_BYTES) throw new Error("size");
    candidates.value = parseCheatFile(file.name, await file.text());
    selection.value = available.value.map((entry) => entry.code);
  } catch {
    invalid.value = true;
  } finally {
    reading.value = false;
  }
}

const pasted = ref("");

function usePasted(html: string, text: string) {
  if (props.disabled) return;
  invalid.value = false;
  pasteInvalid.value = false;
  candidates.value = [];
  selection.value = [];
  confirmed.value = false;
  fileName.value = "";
  try {
    const format = pastedSource(html) ?? t("rom.cheat-finder-pasted");
    candidates.value = parseCheatPaste(html, text, format);
    selection.value = available.value.map((entry) => entry.code);
  } catch {
    pasteInvalid.value = true;
  }
}

function onPaste(event: ClipboardEvent) {
  const data = event.clipboardData;
  if (!data) return;
  const html = data.getData("text/html");
  const text = data.getData("text/plain");
  if (!html && !text) return;
  event.preventDefault();
  pasted.value = text.slice(0, 20000);
  usePasted(html, text);
}

function toggle(code: string, enabled: boolean) {
  selection.value = enabled
    ? [...selection.value, code]
    : selection.value.filter((value) => value !== code);
}

// GameFAQs and most cheat sites refuse server requests, so the page opens in
// the user's browser and its copied text is pasted back here.
async function openForImport() {
  const url = validLink.value;
  if (!url || props.disabled) return;
  window.open(url, "_blank", "noopener,noreferrer");
  opened.value = true;
  await nextTick();
  pasteBox.value?.querySelector("textarea")?.focus({ preventScroll: true });
  pasteBox.value?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function saveLink() {
  const url = validLink.value;
  if (!url || props.disabled || props.existingCodes.includes(url)) return;
  emit("save", [
    {
      title: new URL(url).hostname,
      category: t("rom.cheat-finder-link"),
      version: "",
      code: url,
      favorite: false,
      is_public: isPublic.value,
    },
  ]);
}

function saveSelected() {
  if (!confirmed.value || props.disabled || !version.value.trim()) return;
  emit(
    "save",
    selected.value.map((entry) => ({
      title: entry.title,
      code: entry.code,
      category: entry.format,
      version: version.value.trim(),
      favorite: false,
      is_public: isPublic.value,
    })),
  );
}
</script>

<template>
  <section class="r-cheat-finder">
    <h3>{{ t("rom.cheat-finder") }}</h3>
    <p>{{ t("rom.cheat-finder-info") }}</p>
    <div class="r-cheat-finder__actions">
      <RButton
        v-for="provider in CHEAT_PROVIDERS"
        :key="provider.name"
        :href="providerSearch(provider.host, game, platform, region)"
        target="_blank"
        rel="noopener noreferrer"
        variant="outlined"
        prepend-icon="mdi-open-in-new"
      >
        {{ provider.name }}
      </RButton>
    </div>
    <div class="r-cheat-finder__actions">
      <RTextField
        v-model="link"
        :label="t('rom.cheat-finder-link')"
        :maxlength="2048"
        clearable
      />
      <RButton
        color="primary"
        prepend-icon="mdi-download-box-outline"
        :disabled="disabled || !validLink"
        @click="openForImport"
      >
        {{ t("rom.cheat-finder-open-import") }}
      </RButton>
      <RButton
        variant="text"
        :disabled="disabled || !validLink || existingCodes.includes(validLink)"
        @click="saveLink"
      >
        {{ t("rom.cheat-finder-link-only") }}
      </RButton>
    </div>
    <p v-if="opened" class="r-cheat-finder__opened" role="status">
      {{ t("rom.cheat-finder-open-info") }}
    </p>
    <h4>{{ t("rom.cheat-finder-import") }}</h4>
    <p>{{ t("rom.cheat-finder-import-info") }}</p>
    <RDropzone
      :disabled="disabled || reading"
      accept=".cht,.pnach"
      compact
      :title="fileName || t('settings.appdata-choose-file')"
      hint=".cht / .pnach"
      :active-title="t('common.dropzone-drag-over')"
      :input-label="t('settings.appdata-choose-file')"
      @files="pick"
    />
    <h4>{{ t("rom.cheat-finder-paste") }}</h4>
    <p>{{ t("rom.cheat-finder-paste-info") }}</p>
    <!-- The paste event bubbles up from the field's textarea. -->
    <div ref="pasteBox" class="r-cheat-finder__paste" @paste="onPaste">
      <RTextField
        v-model="pasted"
        :label="t('rom.cheat-finder-paste-label')"
        :disabled="disabled"
        :maxlength="20000"
        :rows="3"
        multiline
        mono
      />
    </div>
    <div class="r-cheat-finder__actions">
      <RButton
        variant="outlined"
        prepend-icon="mdi-text-box-search-outline"
        :disabled="disabled || !pasted.trim()"
        @click="usePasted('', pasted)"
      >
        {{ t("rom.cheat-finder-paste-read") }}
      </RButton>
    </div>
    <p v-if="invalid" role="alert">{{ t("rom.cheat-finder-invalid") }}</p>
    <p v-if="pasteInvalid" role="alert">
      {{ t("rom.cheat-finder-paste-invalid") }}
    </p>
    <template v-if="available.length">
      <RTextField
        v-model="version"
        :label="t('rom.cheat-version')"
        :maxlength="120"
      />
      <div class="r-cheat-finder__actions">
        <RButton
          variant="text"
          @click="selection = available.map((entry) => entry.code)"
        >
          {{ t("rom.cheat-finder-select-all") }}
        </RButton>
        <RButton variant="text" @click="selection = []">
          {{ t("common.cancel") }}
        </RButton>
      </div>
      <div v-for="entry in available" :key="entry.code">
        <RCheckbox
          :model-value="selection.includes(entry.code)"
          :label="entry.title"
          @update:model-value="toggle(entry.code, Boolean($event))"
        />
        <pre>{{ entry.code }}</pre>
      </div>
      <RSwitch
        v-model="isPublic"
        :label="
          isPublic
            ? t('rom.cheat-finder-public-on')
            : t('rom.cheat-finder-public-off')
        "
      />
      <RCheckbox v-model="confirmed" :label="t('rom.cheat-finder-confirm')" />
      <RButton
        color="primary"
        :disabled="
          disabled || !confirmed || !version.trim() || !selected.length
        "
        @click="saveSelected"
      >
        {{ t("common.save") }} ({{ selected.length }})
      </RButton>
    </template>
  </section>
</template>

<style scoped>
.r-cheat-finder {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  padding: var(--r-space-4);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
}
.r-cheat-finder h3,
.r-cheat-finder h4,
.r-cheat-finder p {
  margin: 0;
}
.r-cheat-finder__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--r-space-2);
}
.r-cheat-finder__actions > :first-child {
  min-width: 0;
}
.r-cheat-finder__opened {
  padding: var(--r-space-2) var(--r-space-3);
  border-radius: var(--r-radius-md);
  background: var(--r-color-bg-muted, var(--r-color-surface));
  border: 1px solid var(--r-color-brand-primary);
}
.r-cheat-finder pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
