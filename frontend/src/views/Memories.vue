<script setup lang="ts">
// Memories (rommking): every gallery screenshot across the library in one
// place. "Mine" holds your own (private until you share one); "Community"
// holds what other players shared. Filters for platform, game, how the
// picture was made (stream capture or achievement moment), favourites and a
// date range. A picture opens full screen with star, share and download.
// Save and state thumbnails never show here: the API only returns gallery
// screenshots, and hidden games stay hidden.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import type { MemorySchema } from "@/__generated__";
import { usePageTitle } from "@/composables/usePageTitle";
import { useSnackbar } from "@/composables/useSnackbar";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import {
  RButton,
  RCarousel,
  RCheckbox,
  RDateField,
  REmptyState,
  RSegmentedControl,
  RSelect,
  RSpinner,
} from "@/lib";
import type { SegmentedControlItem } from "@/lib/primitives/RSegmentedControl/types";
import { ROUTES } from "@/plugins/router";
import screenshotApi, {
  type MemoryKind,
  type MemoryScope,
} from "@/services/api/screenshot";
import storePlatforms from "@/stores/platforms";
import { toBrowserLocale } from "@/utils";
import { errorMessage } from "@/utils/errorMessage";
import { ACHIEVEMENT_SHOTS_KEY } from "@/utils/memories";

const PAGE = 60;

const { t, locale } = useI18n();
usePageTitle(() => t("memories.title"));
const route = useRoute();
const router = useRouter();
const snackbar = useSnackbar();
const platformsStore = storePlatforms();

const scope = ref<MemoryScope>(
  route.query.scope === "community" ? "community" : "mine",
);
const platformId = ref<number | null>(null);
const kind = ref<MemoryKind | null>(null);
const favorites = ref(false);
const since = ref<Date | null>(null);
const until = ref<Date | null>(null);
const romId = ref<number | null>(Number(route.query.rom) || null);
const romName = ref("");

const items = ref<MemorySchema[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref("");

const achievementShots = useUserLocalStorage(ACHIEVEMENT_SHOTS_KEY, false);

const scopeItems = computed<SegmentedControlItem<MemoryScope>[]>(() => [
  { id: "mine", label: t("memories.mine"), icon: "mdi-account-outline" },
  {
    id: "community",
    label: t("memories.community"),
    icon: "mdi-account-group-outline",
  },
]);
const platformItems = computed(() => [
  { title: t("memories.all-platforms"), value: null },
  ...[...platformsStore.filledPlatforms]
    .sort((a, b) => a.display_name.localeCompare(b.display_name))
    .map((p) => ({ title: p.display_name, value: p.id })),
]);
const kindItems = computed(() => [
  { title: t("memories.kind-all"), value: null },
  { title: t("memories.kind-moment"), value: "moment" },
  { title: t("memories.kind-achievement"), value: "achievement" },
]);

function day(date: Date | null): string | null {
  if (!date) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

let requestId = 0;
async function load(append = false) {
  const id = ++requestId;
  loading.value = true;
  error.value = "";
  try {
    const page = await screenshotApi.getMemories({
      scope: scope.value,
      platformId: platformId.value,
      romId: romId.value,
      favorites: scope.value === "mine" && favorites.value,
      kind: kind.value,
      since: day(since.value),
      until: day(until.value),
      limit: PAGE,
      offset: append ? items.value.length : 0,
    });
    if (id !== requestId) return;
    items.value = append ? [...items.value, ...page.items] : page.items;
    total.value = page.total;
    const first = page.items[0];
    if (romId.value && first) romName.value = first.rom_name;
  } catch (e) {
    if (id === requestId)
      error.value = t("memories.load-error", { error: errorMessage(e) });
  } finally {
    if (id === requestId) loading.value = false;
  }
}

watch(
  [scope, platformId, kind, favorites, since, until, romId],
  () => {
    void router.replace({
      query: {
        ...(scope.value === "community" ? { scope: "community" } : {}),
        ...(romId.value ? { rom: String(romId.value) } : {}),
      },
    });
    void load();
  },
  { immediate: true },
);

const hasMore = computed(() => items.value.length < total.value);
const hasFilters = computed(
  () =>
    platformId.value !== null ||
    kind.value !== null ||
    favorites.value ||
    since.value !== null ||
    until.value !== null ||
    romId.value !== null,
);
function clearFilters() {
  platformId.value = null;
  kind.value = null;
  favorites.value = false;
  since.value = null;
  until.value = null;
  romId.value = null;
}
function onlyThisGame(memory: MemorySchema) {
  romName.value = memory.rom_name;
  romId.value = memory.rom_id;
  viewerOpen.value = false;
}

const dateFormat = computed(
  () =>
    new Intl.DateTimeFormat(toBrowserLocale(locale.value), {
      dateStyle: "medium",
      timeStyle: "short",
    }),
);
function when(memory: MemorySchema): string {
  return dateFormat.value.format(new Date(memory.created_at));
}
function badge(memory: MemorySchema): string {
  if (memory.memory_kind === "achievement")
    return memory.memory_note
      ? t("memories.badge-achievement-named", { title: memory.memory_note })
      : t("memories.badge-achievement");
  if (memory.memory_kind === "moment") return t("memories.badge-moment");
  return "";
}

// ---------- Full-screen viewer ----------
const viewerOpen = ref(false);
const viewerIndex = ref(0);
function openViewer(index: number) {
  viewerIndex.value = index;
  viewerOpen.value = true;
}
const current = computed(() => items.value[viewerIndex.value]);
const isMine = computed(() => scope.value === "mine");

function replace(updated: Partial<MemorySchema> & { id: number }) {
  items.value = items.value.map((m) =>
    m.id === updated.id ? { ...m, ...updated } : m,
  );
}
async function toggleFavorite(memory: MemorySchema) {
  const next = !memory.is_favorite;
  try {
    await screenshotApi.setScreenshotFavorite({
      id: memory.id,
      isFavorite: next,
    });
    replace({ id: memory.id, is_favorite: next });
  } catch (e) {
    snackbar.error(t("memories.save-error", { error: errorMessage(e) }));
  }
}
async function toggleShared(memory: MemorySchema) {
  const next = !memory.is_public;
  try {
    await screenshotApi.setScreenshotVisibility({
      id: memory.id,
      isPublic: next,
    });
    replace({ id: memory.id, is_public: next });
    snackbar.success(next ? t("memories.shared") : t("memories.unshared"));
  } catch (e) {
    snackbar.error(t("memories.save-error", { error: errorMessage(e) }));
  }
}
</script>

<template>
  <div class="r-mem">
    <header class="r-mem__head">
      <div>
        <h1><span aria-hidden="true">📸 </span>{{ t("memories.title") }}</h1>
        <p class="r-mem__sub">{{ t("memories.subtitle") }}</p>
      </div>
      <!-- Labelled items need the tab variant: segmented is a fixed-size
           icon-only cluster and squeezes the labels under its pill. -->
      <RSegmentedControl
        v-model="scope"
        :items="scopeItems"
        variant="tab"
        :aria-label="t('memories.title')"
      />
    </header>

    <section class="r-mem__filters" :aria-label="t('memories.filters')">
      <RSelect
        v-model="platformId"
        :items="platformItems"
        :label="t('memories.platform')"
        variant="outlined"
        density="comfortable"
        hide-details
      />
      <RSelect
        v-model="kind"
        :items="kindItems"
        :label="t('memories.kind')"
        variant="outlined"
        density="comfortable"
        hide-details
      />
      <RDateField
        v-model="since"
        density="comfortable"
        hide-details
        clearable
        :max="until"
        :placeholder="t('memories.since')"
        :aria-label="t('memories.since')"
      />
      <RDateField
        v-model="until"
        density="comfortable"
        hide-details
        clearable
        :min="since"
        :placeholder="t('memories.until')"
        :aria-label="t('memories.until')"
      />
      <RCheckbox
        v-if="isMine"
        v-model="favorites"
        :label="t('memories.favorites-only')"
        hide-details
      />
      <RButton
        v-if="romId"
        class="r-mem__game-chip"
        variant="translucent"
        size="small"
        prepend-icon="mdi-close"
        :aria-label="t('memories.clear-game')"
        @click="romId = null"
      >
        {{ romName || t("memories.this-game") }}
      </RButton>
      <RButton
        v-if="hasFilters"
        variant="text"
        size="small"
        prepend-icon="mdi-filter-remove-outline"
        @click="clearFilters"
      >
        {{ t("memories.clear-filters") }}
      </RButton>
    </section>

    <p v-if="isMine" class="r-mem__auto">
      <RCheckbox
        v-model="achievementShots"
        :label="t('memories.achievement-shots')"
        hide-details
      />
      <span class="r-mem__hint">{{
        t("memories.achievement-shots-hint")
      }}</span>
    </p>

    <p v-if="error" class="r-mem__error" role="alert">{{ error }}</p>

    <div v-if="loading && items.length === 0" class="r-mem__loading">
      <RSpinner />
    </div>
    <REmptyState
      v-else-if="items.length === 0 && !error"
      icon="mdi-image-multiple-outline"
      :title="
        hasFilters
          ? t('memories.empty-filtered')
          : isMine
            ? t('memories.empty-mine')
            : t('memories.empty-community')
      "
      :hint="isMine && !hasFilters ? t('memories.empty-mine-hint') : undefined"
    />

    <template v-else>
      <p class="r-mem__count">
        {{ t("memories.count", { n: total }, total) }}
      </p>
      <ul class="r-mem__grid">
        <li v-for="(memory, index) in items" :key="memory.id">
          <button
            type="button"
            class="r-mem__card"
            :aria-label="t('memories.open', { game: memory.rom_name })"
            @click="openViewer(index)"
          >
            <img :src="memory.download_path" :alt="''" loading="lazy" />
            <span class="r-mem__marks" aria-hidden="true">
              <span v-if="memory.is_favorite">⭐</span>
              <span v-if="memory.memory_kind === 'achievement'">🏆</span>
              <span v-if="isMine && memory.is_public">👥</span>
            </span>
          </button>
          <div class="r-mem__caption">
            <RouterLink
              class="r-mem__game"
              :to="{ name: ROUTES.ROM, params: { rom: memory.rom_id } }"
            >
              {{ memory.rom_name }}
            </RouterLink>
            <span class="r-mem__meta">
              {{ memory.platform_name }} · {{ when(memory) }}
              <template v-if="!isMine"> · {{ memory.username }}</template>
            </span>
            <span v-if="badge(memory)" class="r-mem__badge">
              {{ badge(memory) }}
            </span>
          </div>
        </li>
      </ul>
      <div v-if="hasMore" class="r-mem__more">
        <RButton variant="translucent" :loading="loading" @click="load(true)">
          {{ t("memories.load-more") }}
        </RButton>
      </div>
    </template>

    <RCarousel
      v-if="viewerOpen"
      v-model="viewerIndex"
      :items="items"
      fullscreen
      :aria-label="t('memories.title')"
      @close="viewerOpen = false"
    >
      <template #default="{ item }">
        <figure class="r-mem__view">
          <img :src="item.download_path" :alt="item.rom_name" />
          <figcaption v-if="current && current.id === item.id">
            <span class="r-mem__view-title">{{ item.rom_name }}</span>
            <span class="r-mem__meta">
              {{ item.platform_name }} · {{ when(item) }}
              <template v-if="!isMine"> · {{ item.username }}</template>
            </span>
            <span v-if="badge(item)" class="r-mem__badge">
              {{ badge(item) }}
            </span>
            <span class="r-mem__actions">
              <RButton
                v-if="isMine"
                size="small"
                variant="translucent"
                :prepend-icon="
                  item.is_favorite ? 'mdi-star' : 'mdi-star-outline'
                "
                :aria-pressed="item.is_favorite ? 'true' : 'false'"
                @click="toggleFavorite(item)"
              >
                {{
                  item.is_favorite ? t("memories.unstar") : t("memories.star")
                }}
              </RButton>
              <RButton
                v-if="isMine"
                size="small"
                variant="translucent"
                :prepend-icon="
                  item.is_public ? 'mdi-account-group' : 'mdi-lock-outline'
                "
                @click="toggleShared(item)"
              >
                {{
                  item.is_public ? t("memories.unshare") : t("memories.share")
                }}
              </RButton>
              <RButton
                size="small"
                variant="translucent"
                prepend-icon="mdi-download"
                :href="item.download_path"
                :download="item.file_name"
              >
                {{ t("memories.download") }}
              </RButton>
              <RButton
                size="small"
                variant="text"
                prepend-icon="mdi-filter-variant"
                @click="onlyThisGame(item)"
              >
                {{ t("memories.only-this-game") }}
              </RButton>
            </span>
          </figcaption>
        </figure>
      </template>
    </RCarousel>
  </div>
</template>

<style scoped>
.r-mem {
  max-width: 1400px;
  margin: 0 auto;
  padding: 24px 20px 48px;
}
.r-mem__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 24px;
  margin-bottom: 16px;
}
.r-mem__head h1 {
  margin: 0;
  font-size: 1.8rem;
}
.r-mem__sub {
  margin: 4px 0 0;
  color: var(--r-color-fg-muted);
}
.r-mem__filters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}
.r-mem__game-chip {
  justify-self: start;
}
.r-mem__auto {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin: 4px 0 16px;
}
.r-mem__hint,
.r-mem__count,
.r-mem__meta {
  color: var(--r-color-fg-muted);
  font-size: 0.85rem;
}
.r-mem__error {
  color: var(--r-color-danger);
}
.r-mem__loading,
.r-mem__more {
  display: flex;
  justify-content: center;
  padding: 24px 0;
}
.r-mem__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-mem__card {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--r-color-border);
  border-radius: 10px;
  background: var(--r-color-bg-elevated);
  cursor: pointer;
}
.r-mem__card img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.2s ease;
}
.r-mem__card:hover img,
.r-mem__card:focus-visible img {
  transform: scale(1.03);
}
.r-mem__card:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 2px;
}
.r-mem__marks {
  position: absolute;
  top: 6px;
  right: 6px;
  display: flex;
  gap: 4px;
  font-size: 0.95rem;
  filter: drop-shadow(0 1px 2px var(--r-color-overlay-scrim-strong));
}
.r-mem__caption {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 2px 0;
}
.r-mem__game {
  overflow: hidden;
  color: var(--r-color-fg);
  font-weight: 600;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.r-mem__game:hover {
  text-decoration: underline;
}
.r-mem__badge {
  font-size: 0.8rem;
}
.r-mem__view {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 100%;
  margin: 0;
}
.r-mem__view img {
  min-height: 0;
  max-width: 100%;
  flex: 1;
  object-fit: contain;
}
.r-mem__view figcaption {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  text-align: center;
}
.r-mem__view-title {
  font-weight: 600;
}
.r-mem__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 4px;
}
html[data-bp~="xs"] .r-mem {
  padding: 16px 12px 40px;
}
html[data-bp~="xs"] .r-mem__filters {
  grid-template-columns: 1fr 1fr;
}
html[data-bp~="xs"] .r-mem__grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
</style>
