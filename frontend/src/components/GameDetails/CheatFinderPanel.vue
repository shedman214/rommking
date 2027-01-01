<script setup lang="ts">
import { isAxiosError } from "axios";
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { CheatCodePayload } from "@/__generated__";
import {
  RButton,
  RCheckbox,
  RDropzone,
  RSelect,
  RSwitch,
  RTextField,
} from "@/lib";
import cheatCodes from "@/services/api/cheatCodes";
import { focusFromInput } from "@/utils/autofocus";
import {
  CHEAT_PROVIDERS,
  directImportHost,
  LIBRETRO_LIMITS,
  MAX_CHEAT_FILE_BYTES,
  MAX_DIRECT_IMPORT,
  MAX_CHEAT_IMPORT,
  parseCheatFile,
  parseCheatPaste,
  pastedSource,
  providerSearch,
  readableCode,
  sourceLink,
  type ImportedCheat,
} from "./cheatFinder";

const props = defineProps<{
  romId: number;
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
const listStart = ref<HTMLElement | null>(null);

// Codes loaded by a button land below the file and paste boxes: bring the
// list into view so the result is not missed.
async function revealList() {
  await nextTick();
  listStart.value?.scrollIntoView?.({ block: "start", behavior: "smooth" });
}
const directHost = computed(() =>
  validLink.value ? directImportHost(validLink.value) : null,
);
// rommking: reading a page on the server, or a status line about it.
const importing = ref(false);
const importNote = ref("");
// libretro's cheat database: the files for this game and the one shown.
const libretroMatches = ref<string[]>([]);
const libretroName = ref("");
const libretroLoading = ref(false);
const libretroNote = ref("");
const available = computed(() =>
  candidates.value.filter((entry) => !props.existingCodes.includes(entry.code)),
);
const selected = computed(() =>
  available.value.filter((entry) => selection.value.includes(entry.code)),
);
// A long list (a libretro file can hold hundreds of codes) gets a filter and
// scrolls inside its own box instead of stretching the page.
const LONG_LIST = 12;
const filter = ref("");
// A new list starts unfiltered.
watch(candidates, () => (filter.value = ""));
const shown = computed(() => {
  const words = filter.value.trim().toLocaleLowerCase();
  if (!words) return available.value;
  return available.value.filter((entry) =>
    `${entry.title}\n${entry.code}`.toLocaleLowerCase().includes(words),
  );
});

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

function clearCandidates() {
  invalid.value = false;
  pasteInvalid.value = false;
  candidates.value = [];
  selection.value = [];
  confirmed.value = false;
  fileName.value = "";
}

function stem(name: string) {
  return name.replace(/\.[^.]+$/, "");
}

async function findLibretro(name?: string) {
  if (props.disabled || libretroLoading.value) return;
  libretroLoading.value = true;
  libretroNote.value = "";
  clearCandidates();
  try {
    const { data } = await cheatCodes.libretro(props.romId, name);
    libretroMatches.value = data.matches;
    libretroName.value = data.name ?? "";
    if (!data.name || !data.content) {
      libretroNote.value = t("rom.cheat-libretro-none");
      return;
    }
    candidates.value = parseCheatFile(data.name, data.content, LIBRETRO_LIMITS);
    version.value = stem(data.name).slice(0, 120);
    libretroNote.value = t("rom.cheat-libretro-count", {
      n: candidates.value.length,
    });
    void revealList();
  } catch {
    libretroNote.value = t("rom.cheat-libretro-error");
  } finally {
    libretroLoading.value = false;
  }
}

function usePasted(
  html: string,
  text: string,
  source?: string,
  maxCount = MAX_CHEAT_IMPORT,
) {
  if (props.disabled) return false;
  invalid.value = false;
  pasteInvalid.value = false;
  candidates.value = [];
  selection.value = [];
  confirmed.value = false;
  fileName.value = "";
  try {
    const format = source ?? pastedSource(html) ?? t("rom.cheat-finder-pasted");
    candidates.value = parseCheatPaste(html, text, format, maxCount);
    selection.value = available.value
      .slice(0, MAX_CHEAT_IMPORT)
      .map((entry) => entry.code);
    return true;
  } catch {
    pasteInvalid.value = true;
    return false;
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

// Sites that allow it are read by the server, one page per click. Others
// (GameFAQs) refuse servers: the page opens in the user's browser, and when
// they come back after copying it, the clipboard is read (desktop browsers
// ask once for permission); the paste box stays as the fallback.
async function openForImport() {
  const url = validLink.value;
  if (!url || props.disabled || importing.value) return;
  importNote.value = "";
  const host = directHost.value;
  if (host) {
    importing.value = true;
    clearCandidates();
    try {
      const { data } = await cheatCodes.page(url);
      const source =
        CHEAT_PROVIDERS.find((provider) => provider.host === host)?.name ??
        host;
      if (usePasted(data.html, "", source, MAX_DIRECT_IMPORT)) {
        importNote.value = t("rom.cheat-finder-direct-done", {
          n: available.value.length,
        });
        void revealList();
        return;
      }
      // Read, but no code list on it (an article page): copy it by hand.
      pasteInvalid.value = false;
      importNote.value = t("rom.cheat-finder-direct-failed");
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 429) {
        const wait = Number(error.response.headers["retry-after"]) || 30;
        importNote.value = t("rom.cheat-finder-busy", { n: wait });
        return;
      }
      importNote.value = t("rom.cheat-finder-direct-failed");
    } finally {
      importing.value = false;
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
  opened.value = true;
  watchClipboard();
  await nextTick();
  focusFromInput(pasteBox.value?.querySelector("textarea"), {
    preventScroll: true,
  });
  pasteBox.value?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

let watching = false;

function stopClipboard() {
  if (!watching) return;
  watching = false;
  window.removeEventListener("focus", onReturn);
  document.removeEventListener("visibilitychange", onReturn);
}

function watchClipboard() {
  if (watching || typeof navigator.clipboard?.read !== "function") return;
  watching = true;
  window.addEventListener("focus", onReturn);
  document.addEventListener("visibilitychange", onReturn);
}

function onReturn() {
  void readClipboard();
}

async function readClipboard() {
  if (document.visibilityState !== "visible" || !document.hasFocus()) return;
  if (!opened.value || candidates.value.length || props.disabled) return;
  try {
    let html = "";
    let text = "";
    for (const item of await navigator.clipboard.read()) {
      if (!html && item.types.includes("text/html"))
        html = await (await item.getType("text/html")).text();
      if (!text && item.types.includes("text/plain"))
        text = await (await item.getType("text/plain")).text();
    }
    if (!html && !text) return;
    // An unrelated clipboard (copied before the page) reads as no cheats;
    // stay quiet and keep waiting for the copied page.
    const before = pasteInvalid.value;
    if (usePasted(html, text)) {
      pasted.value = text.slice(0, 20000);
      importNote.value = t("rom.cheat-finder-clipboard-read", {
        n: available.value.length,
      });
      void revealList();
      stopClipboard();
    } else {
      pasteInvalid.value = before;
    }
  } catch {
    // Not focused yet, or permission refused: the paste box still works.
  }
}

onBeforeUnmount(stopClipboard);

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
    <div class="r-cheat-finder__libretro" data-test="cheat-libretro">
      <h4>{{ t("rom.cheat-libretro") }}</h4>
      <p>{{ t("rom.cheat-libretro-info") }}</p>
      <div class="r-cheat-finder__actions">
        <RButton
          color="primary"
          prepend-icon="mdi-auto-fix"
          :disabled="disabled"
          :loading="libretroLoading"
          @click="findLibretro()"
        >
          {{ t("rom.cheat-libretro-find") }}
        </RButton>
        <RSelect
          v-if="libretroMatches.length > 1"
          :model-value="libretroName"
          :items="
            libretroMatches.map((name) => ({ title: stem(name), value: name }))
          "
          :label="t('rom.cheat-libretro-version')"
          :disabled="disabled || libretroLoading"
          hide-details
          @update:model-value="findLibretro(String($event))"
        />
      </div>
      <p v-if="libretroNote" role="status">{{ libretroNote }}</p>
    </div>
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
        :loading="importing"
        @click="openForImport"
      >
        {{
          directHost
            ? t("rom.cheat-finder-import-direct")
            : t("rom.cheat-finder-open-import")
        }}
      </RButton>
      <RButton
        variant="text"
        :disabled="disabled || !validLink || existingCodes.includes(validLink)"
        @click="saveLink"
      >
        {{ t("rom.cheat-finder-link-only") }}
      </RButton>
    </div>
    <p v-if="importNote" class="r-cheat-finder__opened" role="status">
      {{ importNote }}
    </p>
    <p v-else-if="opened" class="r-cheat-finder__opened" role="status">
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
      <div ref="listStart" class="r-cheat-finder__list-start" />
      <RTextField
        v-model="version"
        :label="t('rom.cheat-version')"
        :maxlength="120"
      />
      <div class="r-cheat-finder__actions">
        <RButton
          variant="text"
          @click="
            selection = available
              .slice(0, MAX_CHEAT_IMPORT)
              .map((entry) => entry.code)
          "
        >
          {{ t("rom.cheat-finder-select-all") }}
        </RButton>
        <RButton variant="text" @click="selection = []">
          {{ t("common.cancel") }}
        </RButton>
      </div>
      <RTextField
        v-if="available.length > LONG_LIST"
        v-model="filter"
        :label="t('rom.cheat-finder-filter')"
        prepend-inner-icon="mdi-magnify"
        clearable
        hide-details
      />
      <div
        class="r-cheat-finder__list"
        :class="{ 'r-cheat-finder__list--long': available.length > LONG_LIST }"
        data-test="cheat-finder-list"
      >
        <div
          v-for="entry in shown"
          :key="entry.code"
          class="r-cheat-finder__item"
        >
          <RCheckbox
            :model-value="selection.includes(entry.code)"
            :label="entry.title"
            @update:model-value="toggle(entry.code, Boolean($event))"
          />
          <pre>{{ readableCode(entry.code) }}</pre>
        </div>
        <p v-if="!shown.length" class="r-cheat-finder__none">
          {{ t("rom.cheat-finder-filter-none") }}
        </p>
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
      <p v-if="selected.length > MAX_CHEAT_IMPORT" role="alert">
        {{ t("rom.cheat-finder-save-limit", { n: MAX_CHEAT_IMPORT }) }}
      </p>
      <RButton
        color="primary"
        :disabled="
          disabled ||
          !confirmed ||
          !version.trim() ||
          !selected.length ||
          selected.length > MAX_CHEAT_IMPORT
        "
        @click="saveSelected"
      >
        {{ t("common.save") }} ({{ selected.length }})
      </RButton>
    </template>
  </section>
</template>

<style scoped>
.r-cheat-finder__list {
  display: flex;
  flex-direction: column;
}
.r-cheat-finder__list--long {
  max-height: min(60vh, 440px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--r-space-1) var(--r-space-2);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
}
.r-cheat-finder__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--r-space-3);
  padding: 2px 0;
  border-bottom: 1px solid
    color-mix(in srgb, var(--r-color-border) 50%, transparent);
}
.r-cheat-finder__item:last-child {
  border-bottom: 0;
}
.r-cheat-finder__item pre {
  margin: 0 0 0 auto;
  max-width: 100%;
  font-size: var(--r-font-size-sm);
  color: var(--r-color-fg-secondary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.r-cheat-finder__none {
  margin: var(--r-space-2) 0;
  color: var(--r-color-fg-secondary);
}
.r-cheat-finder__list-start {
  /* Clear the fixed top bar when scrolled to. */
  scroll-margin-top: 96px;
}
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
.r-cheat-finder__libretro {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  padding-bottom: var(--r-space-3);
  border-bottom: 1px solid var(--r-color-border);
}
.r-cheat-finder__libretro :deep(.r-select) {
  min-width: min(100%, 320px);
}
.r-cheat-finder pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
