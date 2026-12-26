<script setup lang="ts">
// PageArtDialog: manage the logo and backdrops a game or collection page
// shows. Uploaded art wins over fetched art; only uploads can be removed
// here (fetched art is replaced by the nightly fetch, not deleted).
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useSnackbar } from "@/composables/useSnackbar";
import { useWebpSupport } from "@/composables/useWebpSupport";
import { RButton, RDialog, RIcon } from "@/lib";
import pageArtApi, { type PageArtTarget } from "@/services/api/pageArt";
import storeAuth from "@/stores/auth";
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
  /** Game pages only: the game's theme songs (uploads, Preludarr's, or theme.mp3 in the game's folder). */
  themes?: readonly {
    url: string;
    file_name?: string | null;
    file_id?: number | null;
  }[];
  /** rommking, game pages only: the resolved bezel and the game's platform. */
  bezel?: { url: string; file_name?: string | null } | null;
  platformId?: number;
  platformName?: string;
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

// ---- bezel (rommking) ----
const auth = storeAuth();
const isPlatformAdmin = computed(() =>
  (auth.scopes ?? []).includes("platforms.write"),
);
const bezelInput = ref<HTMLInputElement | null>(null);
const bezelForPlatform = ref(false);
const bezelUrl = ref("");
const BEZEL_SOURCE: Record<string, string> = {
  custom: "This game's own border (uploaded)",
  "platform-custom": "Your border for this platform",
  platform: "Platform border (The Bezel Project)",
};
const bezelSource = computed(() =>
  props.bezel
    ? (BEZEL_SOURCE[props.bezel.file_name ?? ""] ?? "ScreenScraper border")
    : "",
);
async function uploadBezel(file: File) {
  if (bezelForPlatform.value && props.platformId) {
    const id = props.platformId;
    await run(
      () => pageArtApi.setPlatformBezel(id, file),
      "Platform border set",
    );
  } else {
    await run(() => pageArtApi.setBezel(props.target, file), "Border set");
  }
}
async function onBezelFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (file) await uploadBezel(file);
}
async function submitBezelUrl() {
  const u = bezelUrl.value.trim();
  if (!looksLikeUrl(u)) return;
  await run(
    () => pageArtApi.setBezelFromUrl(props.target, u, bezelForPlatform.value),
    bezelForPlatform.value ? "Platform border set" : "Border set",
  );
  bezelUrl.value = "";
}
function removeBezel() {
  if (props.bezel?.file_name === "platform-custom" && props.platformId) {
    const id = props.platformId;
    return run(
      () => pageArtApi.deletePlatformBezel(id),
      "Platform border removed",
    );
  }
  return run(() => pageArtApi.deleteBezel(props.target), "Border removed");
}

// ---- add by link (rommking) ----
const logoUrl = ref("");
const backdropUrl = ref("");
function looksLikeUrl(v: string) {
  return /^https?:\/\/\S+$/i.test(v.trim());
}
async function addUrl(kind: "logo" | "backdrop", url: string) {
  const u = url.trim();
  if (!looksLikeUrl(u)) {
    snackbar.error(t("rom.page-art-url-invalid"));
    return false;
  }
  let ok = false;
  await run(
    async () => {
      await pageArtApi.addFromUrl(props.target, u, kind);
      ok = true;
    },
    kind === "logo"
      ? t("rom.page-art-logo-set")
      : t("rom.page-art-backdrops-added", { count: 1 }),
  );
  return ok;
}
async function submitUrl(kind: "logo" | "backdrop") {
  const field = kind === "logo" ? logoUrl : backdropUrl;
  if (await addUrl(kind, field.value)) field.value = "";
}

// ---- drag and drop (rommking): files, or an image dragged from a web page ----
const dragOver = ref<string | null>(null);
function onDragOver(zone: string, e: DragEvent) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  dragOver.value = zone;
}
function onDragLeave(zone: string, e: DragEvent) {
  const to = e.relatedTarget as Node | null;
  if (!to || !(e.currentTarget as HTMLElement).contains(to)) {
    if (dragOver.value === zone) dragOver.value = null;
  }
}
function droppedUrl(dt: DataTransfer): string | null {
  const uri = dt
    .getData("text/uri-list")
    .split("\n")
    .find((l) => l && !l.startsWith("#"));
  if (uri && looksLikeUrl(uri)) return uri.trim();
  const html = dt.getData("text/html");
  const src = html && /<img[^>]+src=["']([^"']+)["']/i.exec(html)?.[1];
  if (src && looksLikeUrl(src)) return src;
  const text = dt.getData("text/plain");
  return text && looksLikeUrl(text) ? text.trim() : null;
}
async function onDrop(
  zone: "logo" | "backdrop" | "theme" | "bezel",
  e: DragEvent,
) {
  if (zone === "bezel") {
    e.preventDefault();
    dragOver.value = null;
    const file = [...(e.dataTransfer?.files ?? [])].find((f) =>
      f.type.startsWith("image/"),
    );
    if (file) await uploadBezel(file);
    return;
  }
  e.preventDefault();
  dragOver.value = null;
  const dt = e.dataTransfer;
  if (!dt || busy.value) return;
  const files = Array.from(dt.files ?? []);
  if (zone === "theme") {
    const audio = files.find(
      (f) =>
        f.type.startsWith("audio/") ||
        /\.(mp3|ogg|m4a|opus|flac|wav)$/i.test(f.name),
    );
    if (!audio) return snackbar.error(t("rom.page-art-drop-audio"));
    await run(
      () => pageArtApi.setTheme(props.target, audio),
      t("rom.page-art-theme-set"),
    );
    return;
  }
  const images = files.filter((f) => f.type.startsWith("image/"));
  if (images.length) {
    if (zone === "logo") {
      await run(
        () => pageArtApi.setLogo(props.target, images[0]!),
        t("rom.page-art-logo-set"),
      );
    } else {
      await run(
        async () => {
          for (const f of images) await pageArtApi.addBackdrop(props.target, f);
        },
        t("rom.page-art-backdrops-added", { count: images.length }),
      );
    }
    return;
  }
  const url = droppedUrl(dt);
  if (url) await addUrl(zone, url);
  else snackbar.error(t("rom.page-art-drop-image"));
}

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

// Uploaded songs can be removed here; Preludarr's and a theme.mp3 in the
// game's own folder are managed where they live.
function isUploadedTheme(theme: {
  file_name?: string | null;
  file_id?: number | null;
}) {
  return !theme.file_id && /^theme(-|\.)/.test(theme.file_name ?? "");
}
function themeLabel(theme: { file_name?: string | null }, index: number) {
  if (theme.file_name === "preludarr") return t("rom.theme-preludarr");
  const named = /^theme-\d+-(.+)\.[a-z0-9]+$/i.exec(theme.file_name ?? "")?.[1];
  if (named) return named.replace(/-/g, " ");
  return index === 0
    ? t("rom.theme-custom")
    : `${t("rom.theme-custom")} ${index + 1}`;
}
function removeTheme(name: string) {
  return run(
    () => pageArtApi.deleteTheme(props.target, name),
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
  await run(
    async () => {
      for (const file of files)
        await pageArtApi.addBackdrop(props.target, file);
    },
    t("rom.page-art-backdrops-added", { count: files.length }),
  );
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
      <section
        class="r-pa__section"
        :class="{ 'r-pa__section--drop': dragOver === 'logo' }"
        @dragover="onDragOver('logo', $event)"
        @dragleave="onDragLeave('logo', $event)"
        @drop="onDrop('logo', $event)"
      >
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
          <span v-else class="r-pa__muted">{{
            t("rom.page-art-no-logo")
          }}</span>
        </div>
        <form class="r-pa__url" @submit.prevent="submitUrl('logo')">
          <input
            v-model="logoUrl"
            type="url"
            inputmode="url"
            :placeholder="t('rom.page-art-url-ph')"
            :aria-label="t('rom.page-art-url-ph')"
            :disabled="busy"
          />
          <RButton
            type="submit"
            size="small"
            variant="outlined"
            prepend-icon="mdi-link-variant"
            :disabled="busy || !logoUrl.trim()"
          >
            {{ t("rom.page-art-url-add") }}
          </RButton>
        </form>
        <p class="r-pa__hint">{{ t("rom.page-art-logo-hint") }}</p>
      </section>

      <section
        class="r-pa__section"
        :class="{ 'r-pa__section--drop': dragOver === 'backdrop' }"
        @dragover="onDragOver('backdrop', $event)"
        @dragleave="onDragLeave('backdrop', $event)"
        @drop="onDrop('backdrop', $event)"
      >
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
        <form class="r-pa__url" @submit.prevent="submitUrl('backdrop')">
          <input
            v-model="backdropUrl"
            type="url"
            inputmode="url"
            :placeholder="t('rom.page-art-url-ph')"
            :aria-label="t('rom.page-art-url-ph')"
            :disabled="busy"
          />
          <RButton
            type="submit"
            size="small"
            variant="outlined"
            prepend-icon="mdi-link-variant"
            :disabled="busy || !backdropUrl.trim()"
          >
            {{ t("rom.page-art-url-add") }}
          </RButton>
        </form>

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

      <section
        v-if="target.kind === 'rom'"
        class="r-pa__section"
        :class="{ 'r-pa__section--drop': dragOver === 'bezel' }"
        @dragover="onDragOver('bezel', $event)"
        @dragleave="onDragLeave('bezel', $event)"
        @drop="onDrop('bezel', $event)"
      >
        <div class="r-pa__head">
          <h3>Border</h3>
          <div class="r-pa__actions">
            <RButton
              size="small"
              variant="outlined"
              prepend-icon="mdi-image-frame"
              :loading="busy"
              @click="bezelInput?.click()"
            >
              Upload border
            </RButton>
            <RButton
              v-if="
                bezel?.file_name === 'custom' ||
                (bezel?.file_name === 'platform-custom' && isPlatformAdmin)
              "
              size="small"
              variant="text"
              prepend-icon="mdi-delete-outline"
              :disabled="busy"
              @click="removeBezel"
            >
              Remove
            </RButton>
          </div>
        </div>
        <div v-if="bezel" class="r-pa__bezel">
          <img :src="bezel.url" alt="" />
          <span class="r-pa__muted">{{ bezelSource }}</span>
        </div>
        <p v-else class="r-pa__muted">No border for this game yet.</p>
        <label
          v-if="isPlatformAdmin && platformId"
          class="r-pa__check"
          for="r-pa-bezel-platform"
        >
          <input
            id="r-pa-bezel-platform"
            v-model="bezelForPlatform"
            type="checkbox"
          />
          Use for every {{ platformName || "platform" }} game without its own
          border
        </label>
        <form class="r-pa__url" @submit.prevent="submitBezelUrl">
          <input
            v-model="bezelUrl"
            type="url"
            inputmode="url"
            placeholder="https://… link to a PNG border"
            aria-label="Border image link"
          />
          <RButton
            type="submit"
            size="small"
            variant="outlined"
            :disabled="busy || !looksLikeUrl(bezelUrl)"
          >
            Add
          </RButton>
        </form>
        <p class="r-pa__hint">
          A 16:9 PNG with a see-through middle, drawn around the game in the
          browser player and streams. Drop an image here too. You can hide it
          per game while playing.
        </p>
        <input
          ref="bezelInput"
          type="file"
          accept="image/png,image/webp"
          hidden
          @change="onBezelFile"
        />
      </section>

      <section
        v-if="target.kind === 'rom'"
        class="r-pa__section"
        :class="{ 'r-pa__section--drop': dragOver === 'theme' }"
        @dragover="onDragOver('theme', $event)"
        @dragleave="onDragLeave('theme', $event)"
        @drop="onDrop('theme', $event)"
      >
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
          </div>
        </div>
        <ul v-if="themes?.length" class="r-pa__themes">
          <li v-for="(song, i) in themes" :key="song.url" class="r-pa__theme">
            <span class="r-pa__theme-name">{{ themeLabel(song, i) }}</span>
            <audio
              class="r-pa__audio"
              :src="song.url"
              controls
              preload="none"
            />
            <RButton
              v-if="isUploadedTheme(song)"
              size="small"
              variant="text"
              prepend-icon="mdi-delete-outline"
              :disabled="busy"
              :aria-label="`${t('rom.page-art-remove-theme')}: ${themeLabel(song, i)}`"
              @click="removeTheme(song.file_name!)"
            >
              {{ t("rom.page-art-remove-theme") }}
            </RButton>
          </li>
        </ul>
        <p v-else class="r-pa__muted">{{ t("rom.page-art-no-theme") }}</p>
        <p
          v-if="themes?.some((song) => song.file_name === 'preludarr')"
          class="r-pa__hint"
        >
          {{ t("rom.page-art-theme-preludarr") }}
        </p>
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
.r-pa__bezel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 8px;
}
.r-pa__bezel img {
  width: 100%;
  max-width: 420px;
  aspect-ratio: 16 / 9;
  object-fit: contain;
  border-radius: 8px;
  background: var(--r-color-canvas-bg-deep);
}
.r-pa__check {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 4px 0 8px;
  font-size: 13px;
}
.r-pa__logo {
  margin-top: 10px;
  min-height: 90px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-radius-md, 8px);
  background: repeating-conic-gradient(
      rgb(128 128 128 / 0.18) 0 25%,
      transparent 0 50%
    )
    0 0 / 16px 16px;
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
.r-pa__themes {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.r-pa__theme {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}
.r-pa__theme-name {
  flex: 1 1 100%;
  font-size: 13px;
  text-transform: capitalize;
}
.r-pa__theme .r-pa__audio {
  flex: 1 1 220px;
  min-width: 0;
}
.r-pa__audio {
  width: 100%;
  margin: 4px 0;
}
.r-pa__section {
  border-radius: 12px;
  transition:
    box-shadow 0.12s ease,
    background 0.12s ease;
}
.r-pa__section--drop {
  background: color-mix(in srgb, var(--r-color-brand-primary) 12%, transparent);
  box-shadow: inset 0 0 0 2px var(--r-color-brand-primary);
}
.r-pa__url {
  display: flex;
  gap: 8px;
  align-items: center;
  margin: 8px 0;
}
.r-pa__url input {
  flex: 1;
  min-width: 0;
  min-height: 38px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--r-color-border, rgb(255 255 255 / 0.2));
  background: var(--r-color-surface, rgb(255 255 255 / 0.04));
  color: inherit;
  font: inherit;
}
</style>
