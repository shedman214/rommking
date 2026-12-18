<script setup lang="ts">
// PageArtDialog: manage the logo and backdrops a game or collection page
// shows. Uploaded art wins over fetched art; only uploads can be removed
// here (fetched art is replaced by the nightly fetch, not deleted).
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { useSnackbar } from "@/composables/useSnackbar";
import { useWebpSupport } from "@/composables/useWebpSupport";
import { RButton, RDialog, RIcon } from "@/lib";
import pageArtApi, { type PageArtTarget } from "@/services/api/pageArt";
import { toError } from "@/utils/toError";

export interface PageArtBackdrop {
  url: string;
  /** The uploaded file's name; null for fetched art (not removable). */
  fileName: string | null;
}

const props = defineProps<{
  modelValue: boolean;
  target: PageArtTarget;
  logoUrl: string | null;
  hasCustomLogo: boolean;
  backdrops: PageArtBackdrop[];
  /** Game pages only: the current theme music (uploaded, or theme.mp3 in the game's folder). */
  theme?: { url: string; file_name?: string | null } | null;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "changed"): void;
}>();

const { t } = useI18n();
const snackbar = useSnackbar();
const { toWebp } = useWebpSupport();
const busy = ref(false);
const backdropInput = ref<HTMLInputElement | null>(null);
const logoInput = ref<HTMLInputElement | null>(null);
const themeInput = ref<HTMLInputElement | null>(null);

async function onThemeFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  await run(
    () => pageArtApi.setTheme(props.target, file),
    t("rom.page-art-theme-set"),
  );
}

function removeTheme() {
  return run(
    () => pageArtApi.deleteTheme(props.target),
    t("rom.page-art-theme-removed"),
  );
}

async function run(action: () => Promise<unknown>, done: string) {
  busy.value = true;
  try {
    await action();
    snackbar.success(done);
    emit("changed");
  } catch (error) {
    snackbar.error(toError(error).message);
  } finally {
    busy.value = false;
  }
}

async function onBackdropFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (!files.length) return;
  await run(async () => {
    for (const file of files) await pageArtApi.addBackdrop(props.target, file);
  }, t("rom.page-art-backdrops-added", { count: files.length }));
}

async function onLogoFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  await run(
    () => pageArtApi.setLogo(props.target, file),
    t("rom.page-art-logo-set"),
  );
}

function removeBackdrop(fileName: string) {
  return run(
    () => pageArtApi.deleteBackdrop(props.target, fileName),
    t("rom.page-art-backdrop-removed"),
  );
}

function removeLogo() {
  return run(
    () => pageArtApi.deleteLogo(props.target),
    t("rom.page-art-logo-removed"),
  );
}
</script>

<template>
  <RDialog
    :model-value="modelValue"
    icon="mdi-image-edit-outline"
    :width="720"
    scroll-content
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <template #header>
      <span>{{ t("rom.page-art") }}</span>
    </template>

    <template #content>
      <section class="r-pa__section">
        <div class="r-pa__head">
          <h3>{{ t("rom.page-art-logo") }}</h3>
          <div class="r-pa__actions">
            <RButton
              size="small"
              variant="outlined"
              prepend-icon="mdi-upload"
              :loading="busy"
              @click="logoInput?.click()"
            >
              {{ t("rom.page-art-upload-logo") }}
            </RButton>
            <RButton
              v-if="hasCustomLogo"
              size="small"
              variant="text"
              prepend-icon="mdi-delete-outline"
              :disabled="busy"
              @click="removeLogo"
            >
              {{ t("rom.page-art-remove-logo") }}
            </RButton>
          </div>
        </div>
        <div class="r-pa__logo">
          <img v-if="logoUrl" :src="toWebp(logoUrl)" alt="" />
          <span v-else class="r-pa__muted">{{ t("rom.page-art-no-logo") }}</span>
        </div>
        <p class="r-pa__hint">{{ t("rom.page-art-logo-hint") }}</p>
      </section>

      <section class="r-pa__section">
        <div class="r-pa__head">
          <h3>{{ t("rom.page-art-backdrops") }}</h3>
          <RButton
            size="small"
            variant="outlined"
            prepend-icon="mdi-image-plus"
            :loading="busy"
            @click="backdropInput?.click()"
          >
            {{ t("rom.page-art-add-backdrops") }}
          </RButton>
        </div>
        <p class="r-pa__hint">{{ t("rom.page-art-backdrops-hint") }}</p>
        <div v-if="backdrops.length" class="r-pa__grid">
          <figure v-for="b in backdrops" :key="b.url" class="r-pa__tile">
            <img :src="toWebp(b.url)" alt="" loading="lazy" />
            <figcaption>
              <span v-if="b.fileName">{{ t("rom.page-art-uploaded") }}</span>
              <span v-else>SteamGridDB</span>
              <button
                v-if="b.fileName"
                type="button"
                class="r-pa__remove"
                :disabled="busy"
                :aria-label="t('rom.page-art-remove-backdrop')"
                :title="t('rom.page-art-remove-backdrop')"
                @click="removeBackdrop(b.fileName)"
              >
                <RIcon icon="mdi-delete-outline" size="18" />
              </button>
            </figcaption>
          </figure>
        </div>
        <p v-else class="r-pa__muted">{{ t("rom.page-art-no-backdrops") }}</p>
      </section>

      <section v-if="target.kind === 'rom'" class="r-pa__section">
        <div class="r-pa__head">
          <h3>{{ t("rom.page-art-theme") }}</h3>
          <div class="r-pa__actions">
            <RButton
              size="small"
              variant="outlined"
              prepend-icon="mdi-music-note-plus"
              :loading="busy"
              @click="themeInput?.click()"
            >
              {{ t("rom.page-art-upload-theme") }}
            </RButton>
            <RButton
              v-if="theme?.file_name === 'uploaded'"
              size="small"
              variant="text"
              prepend-icon="mdi-delete-outline"
              :disabled="busy"
              @click="removeTheme"
            >
              {{ t("rom.page-art-remove-theme") }}
            </RButton>
          </div>
        </div>
        <audio v-if="theme" class="r-pa__audio" :src="theme.url" controls preload="none" />
        <p v-else class="r-pa__muted">{{ t("rom.page-art-no-theme") }}</p>
        <p class="r-pa__hint">{{ t("rom.page-art-theme-hint") }}</p>
        <input
          ref="themeInput"
          type="file"
          accept="audio/mpeg,audio/ogg,audio/mp4,audio/x-m4a,audio/opus,audio/flac,audio/wav,.mp3,.ogg,.m4a,.opus,.flac,.wav"
          hidden
          @change="onThemeFile"
        />
      </section>

      <input
        ref="backdropInput"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        hidden
        @change="onBackdropFiles"
      />
      <input
        ref="logoInput"
        type="file"
        accept="image/png,image/webp,image/gif,image/jpeg"
        hidden
        @change="onLogoFile"
      />
    </template>
  </RDialog>
</template>

<style scoped>
.r-pa__section + .r-pa__section {
  margin-top: 22px;
}
.r-pa__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.r-pa__head h3 {
  margin: 0;
  font-size: 15px;
}
.r-pa__actions {
  display: flex;
  gap: 6px;
}
.r-pa__logo {
  margin-top: 10px;
  min-height: 90px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-radius-md, 8px);
  background: repeating-conic-gradient(rgb(128 128 128 / 0.18) 0 25%, transparent 0 50%) 0 0 / 16px 16px;
  padding: 10px;
}
.r-pa__logo img {
  max-width: 100%;
  max-height: 120px;
  object-fit: contain;
}
.r-pa__hint {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--r-color-fg-muted, #999);
}
.r-pa__muted {
  color: var(--r-color-fg-muted, #999);
  font-size: 14px;
}
.r-pa__grid {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px;
}
.r-pa__tile {
  margin: 0;
  border-radius: var(--r-radius-md, 8px);
  overflow: hidden;
  background: rgb(0 0 0 / 0.25);
}
.r-pa__tile img {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
}
.r-pa__tile figcaption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  font-size: 12px;
}
.r-pa__remove {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 2px;
  border-radius: 6px;
}
.r-pa__remove:hover {
  background: rgb(255 255 255 / 0.12);
}
.r-pa__audio {
  width: 100%;
  margin: 4px 0;
}
</style>
