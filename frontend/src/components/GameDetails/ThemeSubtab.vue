<script setup lang="ts">
// ThemeSubtab (rommking): the Media tab's Theme music panel. Lists the game's
// theme songs (uploads, Preludarr's, a theme.mp3 in its folder) with a player
// each; editors add songs here and remove uploaded ones. Which song plays is
// picked from the music list on the game page (a song, or Random).
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useCan } from "@/composables/useCan";
import { useRomSync } from "@/composables/useRomSync";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, REmptyState, RIcon } from "@/lib";
import pageArtApi from "@/services/api/pageArt";
import type { DetailedRom } from "@/stores/roms";
import {
  isUploadedTheme,
  themeSongTitle,
  type ThemeSong,
} from "@/utils/themeSongs";
import { toError } from "@/utils/toError";

const MAX_THEMES = 10;
const AUDIO_ACCEPT = "audio/*,.mp3,.ogg,.m4a,.opus,.flac,.wav";

const props = defineProps<{ rom: DetailedRom }>();
const { t } = useI18n();
const snackbar = useSnackbar();
const { refetchRom } = useRomSync();
const canEdit = useCan("rom.edit");

const songs = computed<ThemeSong[]>(
  () => props.rom.resolved_artwork?.filter((a) => a.slot === "theme") ?? [],
);
const uploaded = computed(() => songs.value.filter(isUploadedTheme).length);
const full = computed(() => uploaded.value >= MAX_THEMES);
const busy = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);

function title(song: ThemeSong, index: number) {
  return themeSongTitle(song, index, {
    custom: t("rom.theme-custom"),
    preludarr: t("rom.theme-preludarr"),
  });
}

async function run(action: () => Promise<unknown>, done: string) {
  busy.value = true;
  try {
    await action();
    snackbar.success(done);
    await refetchRom(props.rom.id);
  } catch (error) {
    snackbar.error(toError(error).message);
  } finally {
    busy.value = false;
  }
}

async function onFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = "";
  if (!files.length) return;
  const room = Math.max(0, MAX_THEMES - uploaded.value);
  await run(async () => {
    for (const file of files.slice(0, room)) {
      await pageArtApi.setTheme({ kind: "rom", id: props.rom.id }, file);
    }
  }, t("rom.page-art-theme-set"));
}

function remove(song: ThemeSong) {
  if (!song.file_name) return;
  const name = song.file_name;
  return run(
    () => pageArtApi.deleteTheme({ kind: "rom", id: props.rom.id }, name),
    t("rom.page-art-theme-removed"),
  );
}
</script>

<template>
  <div class="r-themes">
    <header v-if="canEdit" class="r-themes__head">
      <span class="r-themes__count">{{ uploaded }} / {{ MAX_THEMES }}</span>
      <RButton
        size="small"
        variant="outlined"
        prepend-icon="mdi-music-note-plus"
        :loading="busy"
        :disabled="full"
        @click="fileInput?.click()"
      >
        {{ t("rom.page-art-upload-theme") }}
      </RButton>
      <input
        ref="fileInput"
        type="file"
        class="r-themes__input"
        :accept="AUDIO_ACCEPT"
        multiple
        :aria-label="t('rom.page-art-upload-theme')"
        @change="onFiles"
      />
    </header>

    <REmptyState
      v-if="songs.length === 0"
      icon="mdi-music-note-outline"
      :title="t('rom.theme-empty')"
    />

    <ol v-else class="r-themes__list">
      <li
        v-for="(song, i) in songs"
        :key="song.file_name ?? song.url"
        class="r-themes__song"
      >
        <span class="r-themes__num" aria-hidden="true">{{ i + 1 }}</span>
        <span class="r-themes__title">{{ title(song, i) }}</span>
        <!-- eslint-disable-next-line vuejs-accessibility/media-has-caption -- a song has no caption track -->
        <audio
          class="r-themes__audio"
          :src="song.url"
          controls
          preload="none"
          :aria-label="title(song, i)"
        />
        <RButton
          v-if="canEdit && isUploadedTheme(song)"
          class="r-themes__remove"
          size="small"
          variant="text"
          color="danger"
          prepend-icon="mdi-delete-outline"
          :disabled="busy"
          :aria-label="`${t('rom.page-art-remove-theme')}: ${title(song, i)}`"
          @click="remove(song)"
        >
          {{ t("rom.page-art-remove-theme") }}
        </RButton>
      </li>
    </ol>

    <p class="r-themes__help">
      <RIcon icon="mdi-shuffle-variant" size="16" />
      <span>{{ t("rom.theme-songs-help") }}</span>
    </p>
  </div>
</template>

<style scoped>
.r-themes {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-3);
}

.r-themes__head {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.r-themes__count {
  color: var(--r-color-fg-muted);
  font-size: 0.85rem;
}

.r-themes__input {
  display: none;
}

.r-themes__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.r-themes__song {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) minmax(200px, 320px) auto;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  background: var(--r-color-bg-elevated);
}

.r-themes__num {
  color: var(--r-color-fg-muted);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.r-themes__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.r-themes__audio {
  width: 100%;
  height: 36px;
}

.r-themes__help {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--r-color-fg-muted);
  font-size: 0.85rem;
}

/* Phones: title on its own line, the player full width under it. */
html[data-bp~="sm-and-down"] .r-themes__song {
  grid-template-columns: 24px minmax(0, 1fr) auto;
  grid-template-areas:
    "num title remove"
    "audio audio audio";
}
html[data-bp~="sm-and-down"] .r-themes__num {
  grid-area: num;
}
html[data-bp~="sm-and-down"] .r-themes__title {
  grid-area: title;
  white-space: normal;
}
html[data-bp~="sm-and-down"] .r-themes__audio {
  grid-area: audio;
}
html[data-bp~="sm-and-down"] .r-themes__remove {
  grid-area: remove;
}
</style>
