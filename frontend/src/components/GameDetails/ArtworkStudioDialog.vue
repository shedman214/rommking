<script setup lang="ts">
// rommking: Artwork Studio. One place to check a game's art, try a new cover
// before using it, and bring back a cover an edit replaced. Applying goes
// through the same edit call as the Edit dialog, so uploads, locks and the
// media folder behave exactly as before; the Studio only adds the preview,
// the quality checks and the restore list.
import { useObjectUrl } from "@vueuse/core";
import type { Emitter } from "mitt";
import { computed, inject, ref, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { CoverHistoryEntrySchema } from "@/__generated__";
import GameCard from "@/components/GameCard/GameCard.vue";
import { useConfirm } from "@/composables/useConfirm";
import { useEmitterEvent } from "@/composables/useEmitterEvent";
import { useRomSync } from "@/composables/useRomSync";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RDialog, RIcon, RTextField } from "@/lib";
import romApi from "@/services/api/rom";
import storeHeartbeat from "@/stores/heartbeat";
import type { DetailedRom, SimpleRom } from "@/stores/roms";
import type { Events } from "@/types/emitter";
import { toBrowserLocale } from "@/utils";
import {
  artQuality,
  type ArtKind,
  type ArtQuality,
  measureImage,
} from "@/utils/artQuality";

const props = defineProps<{ modelValue: boolean; rom: DetailedRom }>();
const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "open-page-art"): void;
}>();

const { t, locale } = useI18n();
const snackbar = useSnackbar();
const confirm = useConfirm();
const emitter = inject<Emitter<Events>>("emitter");
const heartbeat = storeHeartbeat();
const { applyRomWrite } = useRomSync();

// ---- the game's art, with a quality check for each ----
interface Slot {
  key: string;
  kind: ArtKind;
  label: string;
  url: string;
  source: string;
}
const slots = computed<Slot[]>(() => {
  const art = props.rom.resolved_artwork ?? [];
  const found: Slot[] = [];
  const cover = art.find((a) => a.slot === "cover");
  if (cover) {
    found.push({
      key: "cover",
      kind: "cover",
      label: t("rom.studio-slot-cover"),
      url: cover.url,
      source: props.rom.locked_fields?.includes("url_cover")
        ? t("rom.studio-source-yours")
        : t("rom.studio-source-provider"),
    });
  }
  const logo = art.find((a) => a.slot === "logo");
  if (logo) {
    found.push({
      key: "logo",
      kind: "logo",
      label: t("rom.studio-slot-logo"),
      url: logo.url,
      source:
        logo.file_name === "custom.png"
          ? t("rom.studio-source-yours")
          : t("rom.studio-source-provider"),
    });
  }
  const backdrop = art.find((a) => a.slot === "fanart" && !a.is_video);
  if (backdrop) {
    found.push({
      key: "fanart",
      kind: "background",
      label: t("rom.studio-slot-background"),
      url: backdrop.url,
      source: backdrop.file_name?.startsWith("backdrop-")
        ? t("rom.studio-source-yours")
        : backdrop.is_override
          ? t("rom.studio-source-folder")
          : t("rom.studio-source-provider"),
    });
  }
  return found;
});

const sizes = ref<Record<string, { width: number; height: number } | null>>({});
watch(
  () => [props.modelValue, slots.value.map((s) => s.url).join("|")] as const,
  ([open]) => {
    if (!open) return;
    sizes.value = {};
    for (const slot of slots.value) {
      void measureImage(slot.url).then((size) => {
        sizes.value = { ...sizes.value, [slot.key]: size };
      });
    }
  },
  { immediate: true },
);
function qualityOf(slot: Slot): ArtQuality | null {
  const size = sizes.value[slot.key];
  return size ? artQuality(slot.kind, size) : null;
}

// ---- trying a new cover ----
// Shallow: a File must reach the upload as itself, not as a reactive proxy.
const candidateFile = shallowRef<File | null>(null);
const candidateUrl = ref("");
const linkText = ref("");
const fileUrl = useObjectUrl(candidateFile);
const candidateSrc = computed(() => fileUrl.value || candidateUrl.value || "");
const candidateSize = ref<{ width: number; height: number } | null>(null);
const candidateQuality = computed(() =>
  candidateSize.value ? artQuality("cover", candidateSize.value) : null,
);
watch(candidateSrc, (src) => {
  candidateSize.value = null;
  if (src) {
    void measureImage(src).then((size) => {
      if (candidateSrc.value === src) candidateSize.value = size;
    });
  }
});
const previewRom = computed(() => props.rom as unknown as SimpleRom);

const fileInput = ref<HTMLInputElement | null>(null);
function pickFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  candidateFile.value = file;
  candidateUrl.value = "";
}
function previewLink() {
  const url = linkText.value.trim();
  if (!/^https?:\/\//i.test(url)) {
    snackbar.error(t("rom.studio-link-invalid"), { icon: "mdi-close-circle" });
    return;
  }
  candidateFile.value = null;
  candidateUrl.value = url;
}

const canSearch = computed(() => {
  const sources = heartbeat.value.METADATA_SOURCES;
  return !!(
    sources?.STEAMGRIDDB_API_ENABLED ||
    sources?.STEAM_API_ENABLED ||
    sources?.GOG_API_ENABLED ||
    sources?.IFDB_API_ENABLED
  );
});
// The search dialog answers everyone listening; only take its pick while we asked.
const awaitingSearch = ref(false);
function searchCovers() {
  awaitingSearch.value = true;
  emitter?.emit("showSearchCoverDialog", {
    term: props.rom.name || props.rom.fs_name,
    platformId: props.rom.platform_id,
    rom: props.rom,
  });
}
useEmitterEvent("updateUrlCover", (url) => {
  if (!awaitingSearch.value || !props.modelValue || !url) return;
  awaitingSearch.value = false;
  candidateFile.value = null;
  candidateUrl.value = url;
});

function clearCandidate() {
  candidateFile.value = null;
  candidateUrl.value = "";
  linkText.value = "";
}

const busy = ref(false);
async function applyCandidate() {
  if (!candidateSrc.value || busy.value) return;
  busy.value = true;
  try {
    const rom = candidateFile.value
      ? { ...props.rom, artwork: candidateFile.value }
      : { ...props.rom, url_cover: candidateUrl.value };
    const { data } = await romApi.updateRom({ rom, lock: ["url_cover"] });
    applyRomWrite(data as SimpleRom);
    snackbar.success(t("rom.studio-applied"), { icon: "mdi-check-bold" });
    clearCandidate();
    await loadHistory();
  } catch (error: unknown) {
    const detail = (error as { response?: { data?: { detail?: string } } })
      .response?.data?.detail;
    snackbar.error(detail ?? t("rom.update-failed"), {
      icon: "mdi-close-circle",
    });
  } finally {
    busy.value = false;
  }
}

// ---- covers an edit replaced ----
const history = ref<CoverHistoryEntrySchema[]>([]);
const historyLoaded = ref(false);
async function loadHistory() {
  try {
    const { data } = await romApi.getCoverHistory({ romId: props.rom.id });
    history.value = data;
  } catch {
    history.value = [];
  } finally {
    historyLoaded.value = true;
  }
}
watch(
  () => [props.modelValue, props.rom.id] as const,
  ([open]) => {
    if (open) void loadHistory();
    else {
      clearCandidate();
      awaitingSearch.value = false;
    }
  },
  { immediate: true },
);

function savedLabel(entry: CoverHistoryEntrySchema) {
  return new Date(entry.saved_at).toLocaleString(
    toBrowserLocale(locale.value),
    {
      dateStyle: "medium",
      timeStyle: "short",
    },
  );
}

async function restore(entry: CoverHistoryEntrySchema) {
  if (busy.value) return;
  const ok = await confirm({
    title: t("rom.studio-restore-title"),
    body: t("rom.studio-restore-body"),
    confirmText: t("rom.studio-restore"),
  });
  if (!ok) return;
  busy.value = true;
  try {
    const { data } = await romApi.restoreCover({
      romId: props.rom.id,
      name: entry.name,
    });
    applyRomWrite(data as SimpleRom);
    snackbar.success(t("rom.studio-restored"), { icon: "mdi-check-bold" });
    await loadHistory();
  } catch {
    snackbar.error(t("rom.update-failed"), { icon: "mdi-close-circle" });
  } finally {
    busy.value = false;
  }
}

const QUALITY_ICON: Record<ArtQuality["level"], string> = {
  good: "mdi-check-circle-outline",
  ok: "mdi-information-outline",
  low: "mdi-alert-outline",
};
</script>

<template>
  <RDialog
    :model-value="modelValue"
    icon="mdi-palette-outline"
    :width="860"
    scroll-content
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <template #header>
      <span>{{ t("rom.studio-title") }}</span>
    </template>

    <template #content>
      <div class="r-studio">
        <section class="r-studio__section" aria-labelledby="r-studio-current">
          <h3 id="r-studio-current">
            <RIcon icon="mdi-image-multiple-outline" size="18" />
            {{ t("rom.studio-current") }}
          </h3>
          <p v-if="!slots.length" class="r-studio__hint">
            {{ t("rom.studio-no-art") }}
          </p>
          <ul v-else class="r-studio__slots">
            <li v-for="slot in slots" :key="slot.key" class="r-studio__slot">
              <div
                class="r-studio__thumb"
                :class="`r-studio__thumb--${slot.kind}`"
              >
                <img :src="slot.url" alt="" loading="lazy" />
              </div>
              <p class="r-studio__slot-name">{{ slot.label }}</p>
              <p class="r-studio__slot-source">{{ slot.source }}</p>
              <p
                v-if="qualityOf(slot)"
                class="r-studio__quality"
                :class="`r-studio__quality--${qualityOf(slot)!.level}`"
              >
                <RIcon :icon="QUALITY_ICON[qualityOf(slot)!.level]" size="16" />
                {{
                  t(`rom.studio-quality-${qualityOf(slot)!.level}`, {
                    size: `${qualityOf(slot)!.width} × ${qualityOf(slot)!.height}`,
                  })
                }}
                <template v-if="qualityOf(slot)!.oddShape">
                  · {{ t("rom.studio-quality-shape") }}
                </template>
              </p>
            </li>
          </ul>
          <RButton
            size="small"
            variant="outlined"
            prepend-icon="mdi-image-edit-outline"
            @click="emit('open-page-art')"
          >
            {{ t("rom.studio-page-art") }}
          </RButton>
        </section>

        <section class="r-studio__section" aria-labelledby="r-studio-try">
          <h3 id="r-studio-try">
            <RIcon icon="mdi-image-plus-outline" size="18" />
            {{ t("rom.studio-try") }}
          </h3>
          <p class="r-studio__hint">{{ t("rom.studio-try-hint") }}</p>
          <div class="r-studio__sources">
            <RButton
              variant="outlined"
              prepend-icon="mdi-upload"
              @click="fileInput?.click()"
            >
              {{ t("rom.studio-upload") }}
            </RButton>
            <input
              ref="fileInput"
              type="file"
              accept="image/*"
              class="r-studio__file"
              :aria-label="t('rom.studio-upload')"
              @change="pickFile"
            />
            <RButton
              variant="outlined"
              prepend-icon="mdi-image-search-outline"
              :disabled="!canSearch"
              @click="searchCovers"
            >
              {{ t("rom.studio-search") }}
            </RButton>
            <form class="r-studio__link" @submit.prevent="previewLink">
              <RTextField
                v-model="linkText"
                :label="t('rom.studio-link')"
                placeholder="https://"
                density="compact"
                hide-details
              />
              <RButton
                type="submit"
                variant="flat"
                :disabled="!linkText.trim()"
              >
                {{ t("rom.studio-preview") }}
              </RButton>
            </form>
          </div>

          <div v-if="candidateSrc" class="r-studio__preview">
            <div class="r-studio__preview-card">
              <p class="r-studio__preview-label">
                {{ t("rom.studio-preview-card") }}
              </p>
              <GameCard
                :rom="previewRom"
                :cover-src="candidateSrc"
                size="lg"
                :show-title="false"
                static
                no-hover
              />
            </div>
            <div class="r-studio__preview-page">
              <p class="r-studio__preview-label">
                {{ t("rom.studio-preview-page") }}
              </p>
              <div class="r-studio__hero">
                <img
                  class="r-studio__hero-blur"
                  :src="candidateSrc"
                  alt=""
                  aria-hidden="true"
                />
                <img class="r-studio__hero-cover" :src="candidateSrc" alt="" />
                <span class="r-studio__hero-title">{{ rom.name }}</span>
              </div>
              <p
                v-if="candidateQuality"
                class="r-studio__quality"
                :class="`r-studio__quality--${candidateQuality.level}`"
              >
                <RIcon :icon="QUALITY_ICON[candidateQuality.level]" size="16" />
                {{
                  t(`rom.studio-quality-${candidateQuality.level}`, {
                    size: `${candidateQuality.width} × ${candidateQuality.height}`,
                  })
                }}
                <template v-if="candidateQuality.oddShape">
                  · {{ t("rom.studio-quality-shape") }}
                </template>
              </p>
              <div class="r-studio__preview-actions">
                <RButton
                  variant="flat"
                  prepend-icon="mdi-check"
                  :loading="busy"
                  @click="applyCandidate"
                >
                  {{ t("rom.studio-apply") }}
                </RButton>
                <RButton
                  variant="text"
                  :disabled="busy"
                  @click="clearCandidate"
                >
                  {{ t("common.cancel") }}
                </RButton>
              </div>
            </div>
          </div>
        </section>

        <section class="r-studio__section" aria-labelledby="r-studio-history">
          <h3 id="r-studio-history">
            <RIcon icon="mdi-history" size="18" />
            {{ t("rom.studio-history") }}
          </h3>
          <p v-if="historyLoaded && !history.length" class="r-studio__hint">
            {{ t("rom.studio-history-empty") }}
          </p>
          <ul v-else class="r-studio__history">
            <li
              v-for="entry in history"
              :key="entry.name"
              class="r-studio__kept"
            >
              <img :src="entry.url" alt="" loading="lazy" />
              <p class="r-studio__slot-source">{{ savedLabel(entry) }}</p>
              <RButton
                size="small"
                variant="outlined"
                prepend-icon="mdi-restore"
                :disabled="busy"
                @click="restore(entry)"
              >
                {{ t("rom.studio-restore") }}
              </RButton>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </RDialog>
</template>

<style scoped>
.r-studio {
  display: flex;
  flex-direction: column;
  gap: 22px;
}
.r-studio__section {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}
.r-studio__section h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 1rem;
}
.r-studio__hint {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 0.875rem;
}
.r-studio__slots,
.r-studio__history {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-studio__slot,
.r-studio__kept {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  border: 1px solid var(--r-color-border);
  border-radius: 8px;
  background: var(--r-color-surface);
}
.r-studio__thumb {
  display: grid;
  place-items: center;
  height: 140px;
  border-radius: 6px;
  background: var(--r-color-bg);
  overflow: hidden;
}
.r-studio__thumb img,
.r-studio__kept img {
  max-width: 100%;
  max-height: 140px;
  object-fit: contain;
}
.r-studio__thumb--background img {
  width: 100%;
  height: 100%;
  max-height: none;
  object-fit: cover;
}
.r-studio__kept img {
  align-self: center;
}
.r-studio__slot-name {
  margin: 4px 0 0;
  font-weight: 600;
}
.r-studio__slot-source {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 0.8125rem;
}
.r-studio__quality {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin: 0;
  font-size: 0.8125rem;
}
.r-studio__quality--good {
  color: var(--r-color-success);
}
.r-studio__quality--ok {
  color: var(--r-color-fg-secondary);
}
.r-studio__quality--low {
  color: var(--r-color-warning);
}
.r-studio__sources {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.r-studio__file {
  display: none;
}
.r-studio__link {
  display: flex;
  flex: 1 1 260px;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.r-studio__link :deep(.r-text-field) {
  flex: 1;
  min-width: 0;
}
.r-studio__preview {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 18px;
  width: 100%;
  padding: 14px;
  border: 1px dashed var(--r-color-border-strong);
  border-radius: 8px;
}
.r-studio__preview-card,
.r-studio__preview-page {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.r-studio__preview-label {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}
.r-studio__hero {
  position: relative;
  display: flex;
  align-items: flex-end;
  gap: 14px;
  height: 190px;
  padding: 14px;
  border-radius: 8px;
  overflow: hidden;
  background: var(--r-color-bg);
}
.r-studio__hero-blur {
  position: absolute;
  inset: -20px;
  width: calc(100% + 40px);
  height: calc(100% + 40px);
  object-fit: cover;
  filter: blur(18px) brightness(0.55);
}
.r-studio__hero-cover {
  position: relative;
  height: 100%;
  max-width: 40%;
  object-fit: contain;
  border-radius: 4px;
  box-shadow: 0 6px 18px var(--r-color-overlay-scrim-soft);
}
.r-studio__hero-title {
  position: relative;
  color: var(--r-color-overlay-fg);
  font-size: 1.25rem;
  font-weight: 700;
  text-shadow: 0 2px 6px var(--r-color-overlay-scrim-strong);
}
.r-studio__preview-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

html[data-bp~="xs"] .r-studio__preview {
  grid-template-columns: 1fr;
  justify-items: center;
}
html[data-bp~="xs"] .r-studio__preview-page {
  width: 100%;
}
html[data-bp~="xs"] .r-studio__slots,
html[data-bp~="xs"] .r-studio__history {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
html[data-bp~="xs"] .r-studio__hero {
  height: 150px;
}
</style>
