<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { RomFiltersDict } from "@/__generated__";
import GameCover from "@/components/shared/GameCover.vue";
import { RButton, RIcon, RProgressLinear, RSelect, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import type { SimpleRom } from "@/stores/roms";
import {
  nextSeriesGame,
  seriesAchievementProgress,
  seriesFinished,
} from "@/utils/seriesTracker";

const { t } = useI18n();
const auth = storeAuth();
const allowed = computed(
  () =>
    auth.scopes.includes("roms.read") &&
    auth.scopes.includes("roms.user.read"),
);
const groups = ref<RomFiltersDict | null>(null);
const selected = ref<string | null>(null);
const groupsLoading = ref(false);
const groupsError = ref(false);
let groupsController: AbortController | null = null;
let gamesController: AbortController | null = null;

const items = computed(() => [
  ...(groups.value?.franchises ?? []).map((name) => ({
    value: `franchise:${name}`,
    title: `${name} (${t("rom.franchises", 1)})`,
    name,
    kind: "franchise",
  })),
  ...(groups.value?.collections ?? []).map((name) => ({
    value: `collection:${name}`,
    title: `${name} (${t("rom.collections", 1)})`,
    name,
    kind: "collection",
  })),
]);
const group = computed(() =>
  items.value.find((item) => item.value === selected.value),
);
const roms = ref<SimpleRom[]>([]);
const total = ref<number | null>(null);
const offset = ref(0);
const loading = ref(false);
const error = ref(false);
const more = computed(() => total.value !== null && offset.value < total.value);
const finished = computed(() => roms.value.filter(seriesFinished).length);
const percentage = computed(() =>
  roms.value.length
    ? Math.round((finished.value / roms.value.length) * 100)
    : 0,
);
const next = computed(() => nextSeriesGame(roms.value));
const progressById = computed(
  () =>
    new Map(
      (auth.user?.ra_progression?.results ?? []).flatMap((game) =>
        game.rom_ra_id ? [[game.rom_ra_id, game] as const] : [],
      ),
    ),
);
function achievements(rom: SimpleRom) {
  const counts = seriesAchievementProgress(rom, progressById.value);
  return counts ? t("rom.achievements-progress", counts) : "";
}
function statusLabel(rom: SimpleRom) {
  const status = rom.rom_user.status;
  if (status) return t(`rom.status-${status.replaceAll("_", "-")}`);
  if (seriesFinished(rom)) return t("rom.status-completed-100");
  if (rom.rom_user.now_playing) return t("rom.status-now-playing");
  if (rom.rom_user.last_played) return t("rom.status-incomplete");
  return t("rom.status-none");
}
// first_release_date is already in milliseconds.
function releaseYear(rom: SimpleRom) {
  const date = rom.metadatum.first_release_date;
  return date ? new Date(date).getUTCFullYear() : null;
}

async function loadGroups() {
  if (!auth.user?.id || !allowed.value || groupsLoading.value) return;
  groupsController?.abort();
  const controller = new AbortController();
  groupsController = controller;
  groupsLoading.value = true;
  groupsError.value = false;
  try {
    const { data } = await romApi.getFilterValues({
      signal: controller.signal,
    });
    if (!controller.signal.aborted) groups.value = data;
  } catch {
    if (!controller.signal.aborted) groupsError.value = true;
  } finally {
    if (!controller.signal.aborted) groupsLoading.value = false;
  }
}

async function loadMore() {
  const current = group.value;
  if (!current || !auth.user?.id || !allowed.value || loading.value) return;
  gamesController?.abort();
  const controller = new AbortController();
  gamesController = controller;
  loading.value = true;
  error.value = false;
  try {
    const { data } = await romApi.getRoms({
      ...(current.kind === "franchise"
        ? { selectedFranchises: [current.name] }
        : { selectedCollections: [current.name] }),
      groupByMetaId: true,
      orderBy: "first_release_date",
      orderDir: "asc",
      limit: 50,
      offset: offset.value,
      withCharIndex: false,
      withRomIdIndex: false,
      withTotal: true,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    const unique = new Map(roms.value.map((rom) => [rom.id, rom]));
    for (const rom of data.items) unique.set(rom.id, rom);
    roms.value = [...unique.values()];
    offset.value += data.items.length;
    total.value = data.items.length
      ? (data.total ?? offset.value)
      : offset.value;
  } catch {
    if (!controller.signal.aborted) error.value = true;
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

function clearGames() {
  gamesController?.abort();
  roms.value = [];
  total.value = null;
  offset.value = 0;
  loading.value = false;
  error.value = false;
}

watch(
  selected,
  () => {
    clearGames();
    void loadMore();
  },
  { flush: "sync" },
);

watch(
  [() => auth.user?.id, allowed],
  () => {
    groupsController?.abort();
    groups.value = null;
    groupsLoading.value = false;
    groupsError.value = false;
    selected.value = null;
    clearGames();
    void loadGroups();
  },
  { immediate: true, flush: "sync" },
);
onBeforeUnmount(() => {
  groupsController?.abort();
  gamesController?.abort();
});
</script>

<template>
  <section class="r-series">
    <h2>{{ t("home.series-title") }}</h2>
    <p class="r-series__muted">{{ t("home.series-description") }}</p>
    <RSelect
      v-model="selected"
      :items="items"
      :label="t('home.series-select')"
      :loading="groupsLoading"
      :disabled="groupsLoading || !items.length"
      searchable
      clearable
      variant="outlined"
      hide-details
    />
    <p v-if="groupsError" role="alert">
      {{ t("home.series-unavailable") }}
      <RButton variant="text" @click="loadGroups">
        {{ t("hunt.retry") }}
      </RButton>
    </p>
    <p v-else-if="!groupsLoading && !items.length">
      {{ t("common.no-results") }}
    </p>

    <template v-if="group">
      <div v-if="roms.length" class="r-series__summary">
        <strong data-test="series-progress">
          {{
            t("home.series-progress", { done: finished, total: roms.length })
          }}
        </strong>
        <RProgressLinear
          :model-value="percentage"
          :height="8"
          :aria-label="
            t('home.series-progress', { done: finished, total: roms.length })
          "
        />
        <span v-if="more" class="r-series__muted">
          {{ t("home.series-loaded", { loaded: roms.length, total }) }}
        </span>
      </div>
      <RouterLink
        v-if="next"
        :to="{ name: ROUTES.ROM, params: { rom: next.id } }"
        class="r-series__next"
      >
        <RIcon icon="mdi-play" size="20" />
        <span>
          {{ t("home.series-next") }}: {{ next.name || next.fs_name }}
        </span>
      </RouterLink>
      <ol v-if="roms.length" class="r-series__list">
        <li v-for="rom in roms" :key="rom.id">
          <RouterLink
            :to="{ name: ROUTES.ROM, params: { rom: rom.id } }"
            class="r-series__game"
          >
            <GameCover
              :rom="rom"
              :title="rom.name || rom.fs_name"
              :identified="rom.is_identified"
              force-style="cover_path"
              class="r-series__cover"
            />
            <span class="r-series__identity">
              <strong>{{ rom.name || rom.fs_name }}</strong>
              <span class="r-series__muted">
                {{ rom.platform_display_name }}
                <template v-if="releaseYear(rom)">
                  · {{ releaseYear(rom) }}
                </template>
              </span>
              <span v-if="achievements(rom)" class="r-series__muted">
                {{ achievements(rom) }}
              </span>
            </span>
            <span
              class="r-series__status"
              :class="{ 'r-series__status--done': seriesFinished(rom) }"
            >
              {{ statusLabel(rom) }}
            </span>
          </RouterLink>
        </li>
      </ol>
      <RSpinner v-if="loading" />
      <p v-else-if="error" role="alert">{{ t("home.series-unavailable") }}</p>
      <p v-else-if="!roms.length">{{ t("common.no-results") }}</p>
      <RButton v-if="more || error" :disabled="loading" @click="loadMore">
        {{ t(error ? "hunt.retry" : "home.series-more") }}
      </RButton>
    </template>
  </section>
</template>

<style scoped>
.r-series {
  display: grid;
  gap: var(--r-space-3);
  padding: 20px;
  margin-top: 16px;
  border: 1px solid var(--r-color-border);
  border-radius: 12px;
  background: var(--r-color-panel);
}
.r-series__summary,
.r-series__identity {
  display: grid;
  gap: var(--r-space-1);
  min-width: 0;
  overflow-wrap: anywhere;
}
.r-series__muted {
  color: var(--r-color-fg-secondary);
}
.r-series__next {
  display: flex;
  align-items: center;
  gap: var(--r-space-2);
  justify-self: start;
  max-width: 100%;
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-brand-primary);
  border-radius: 8px;
  color: var(--r-color-fg);
  text-decoration: none;
}
.r-series__next span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.r-series__list {
  display: grid;
  gap: var(--r-space-2);
  list-style: none;
  padding: 0;
}
.r-series__game {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) auto;
  gap: var(--r-space-3);
  align-items: center;
  padding: 8px;
  border: 1px solid var(--r-color-border);
  border-radius: 8px;
  color: var(--r-color-fg);
  text-decoration: none;
}
.r-series__game:hover {
  border-color: var(--r-color-brand-primary);
}
.r-series__cover {
  width: 56px;
}
.r-series__status {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.r-series__status--done {
  color: var(--r-color-success);
}
html[data-bp~="xs"] .r-series {
  padding: 12px;
}
html[data-bp~="xs"] .r-series__game {
  grid-template-columns: 56px minmax(0, 1fr);
}
html[data-bp~="xs"] .r-series__status {
  grid-column: 2;
}
</style>
