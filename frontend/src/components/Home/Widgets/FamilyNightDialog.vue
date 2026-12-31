<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { RomFiltersDict } from "@/__generated__/models/RomFiltersDict";
import GameCover from "@/components/shared/GameCover.vue";
import { useFetchState } from "@/composables/useFetchState";
import { RButton, RDialog, RSelect } from "@/lib";
import { ROUTES } from "@/plugins/router";
import {
  FAMILY_PAGE_SIZE,
  getFamilyNightGames,
  type FamilyMode,
  type FamilyNightFilters,
} from "@/services/api/familyNight";
import romApi from "@/services/api/rom";
import storePlatforms from "@/stores/platforms";
import type { SimpleRom } from "@/stores/roms";

defineOptions({ inheritAttrs: false });

const open = defineModel<boolean>({ required: true });
const { t } = useI18n();
const platforms = storePlatforms();
const mode = ref<FamilyMode>("Split screen");
const platformId = ref<number | null>(null);
const playerCount = ref<string | null>(null);
const ageRatings = ref<string[]>([]);
const games = ref<SimpleRom[]>([]);
const total = ref(0);
const offset = ref(0);
const loading = ref(false);
const failed = ref(false);
const randomPick = ref<SimpleRom | null>(null);
const picking = ref(false);
let controller: AbortController | null = null;
let randomController: AbortController | null = null;

const {
  state: facets,
  isLoading: facetsLoading,
  error: facetsError,
  execute: loadFacets,
} = useFetchState<RomFiltersDict | null>(
  async () => (await romApi.getRomFilters()).data,
  null,
);

const modes = computed(() => [
  { title: t("rom.game-mode-split-screen"), value: "Split screen" },
  { title: t("rom.game-mode-co-operative"), value: "Co-operative" },
  { title: t("rom.game-mode-multiplayer"), value: "Multiplayer" },
]);

const platformItems = computed(() =>
  platforms.filledPlatforms.map((p) => ({
    title: p.display_name,
    value: p.id,
  })),
);

function snapshot(): FamilyNightFilters {
  return {
    mode: mode.value,
    platformId: platformId.value,
    playerCount: playerCount.value,
    ageRatings: [...ageRatings.value],
  };
}

function cancelPick() {
  randomController?.abort();
  randomController = null;
  picking.value = false;
  randomPick.value = null;
}

async function loadPage(nextOffset: number) {
  controller?.abort();
  cancelPick();
  const request = new AbortController();
  controller = request;
  loading.value = true;
  failed.value = false;
  games.value = [];
  try {
    const page = await getFamilyNightGames(
      snapshot(),
      nextOffset,
      request.signal,
    );
    if (controller !== request) return;
    if (!page.items.length && nextOffset > 0) {
      await loadPage(0);
      return;
    }
    total.value = page.total ?? 0;
    offset.value = nextOffset;
    games.value = page.items;
  } catch {
    if (controller === request) {
      failed.value = true;
      total.value = 0;
    }
  } finally {
    if (controller === request) loading.value = false;
  }
}

async function pickRandom() {
  if (!total.value || loading.value || picking.value) return;
  const request = new AbortController();
  randomController = request;
  picking.value = true;
  failed.value = false;
  randomPick.value = null;
  try {
    const page = await getFamilyNightGames(
      snapshot(),
      Math.floor(Math.random() * total.value),
      request.signal,
      1,
    );
    if (randomController !== request) return;
    randomPick.value = page.items[0] ?? null;
    if (!randomPick.value) {
      await loadPage(0);
    }
  } catch {
    if (randomController === request) failed.value = true;
  } finally {
    if (randomController === request) picking.value = false;
  }
}

watch([mode, platformId, playerCount, ageRatings], () => void loadPage(0), {
  immediate: true,
  deep: true,
});

onBeforeUnmount(() => {
  controller?.abort();
  controller = null;
  cancelPick();
});

const results = computed(() =>
  randomPick.value ? [randomPick.value] : games.value,
);
</script>

<template>
  <RDialog
    v-model="open"
    width="760px"
    icon="mdi-account-group-outline"
    scroll-content
    full-height-on-mobile
  >
    <template #header>{{ t("home.family-night") }}</template>
    <template #content>
      <p class="family-night__hint">{{ t("home.family-night-hint") }}</p>
      <div class="family-night__filters">
        <RSelect
          v-model="mode"
          :items="modes"
          :label="t('rom.game-modes')"
          prefix-label="stacked"
          hide-details
        />
        <RSelect
          v-model="platformId"
          :items="platformItems"
          :label="t('home.widget-roulette-platform')"
          searchable
          clearable
          prefix-label="stacked"
          hide-details
        />
        <RSelect
          v-model="playerCount"
          :items="facets?.player_counts ?? []"
          :label="t('platform.player-count')"
          :loading="facetsLoading"
          clearable
          prefix-label="stacked"
          hide-details
        />
        <RSelect
          v-model="ageRatings"
          :items="facets?.age_ratings ?? []"
          :label="t('rom.age-ratings')"
          :loading="facetsLoading"
          multiple
          clearable
          prefix-label="stacked"
          hide-details
        />
      </div>
      <RButton v-if="facetsError" variant="outlined" @click="loadFacets()">
        {{ t("common.try-again") }}
      </RButton>
      <div class="family-night__actions">
        <RButton
          data-test="family-night-random"
          prepend-icon="mdi-dice-5-outline"
          :loading="picking"
          :disabled="loading || !total"
          @click="pickRandom"
        >
          {{ t("home.widget-random-pick") }}
        </RButton>
        <RButton
          v-if="randomPick"
          variant="outlined"
          @click="randomPick = null"
        >
          {{ t("common.search") }}
        </RButton>
      </div>
      <p v-if="loading" role="status">{{ t("common.loading-ellipsis") }}</p>
      <div v-else-if="failed" role="status">
        <p>{{ t("home.widget-random-pick-error") }}</p>
        <RButton variant="outlined" @click="loadPage(0)">
          {{ t("common.try-again") }}
        </RButton>
      </div>
      <p v-else-if="!results.length" role="status">
        {{ t("home.widget-roulette-empty") }}
      </p>
      <div v-else class="family-night__results">
        <router-link
          v-for="rom in results"
          :key="rom.id"
          class="family-night__game"
          :to="{ name: ROUTES.ROM, params: { rom: rom.id } }"
          @click="open = false"
        >
          <GameCover
            :rom="rom"
            :title="rom.name || rom.fs_name"
            :identified="rom.is_identified"
            class="family-night__cover"
            responsive
          />
          <div class="family-night__game-info">
            <strong>{{ rom.name || rom.fs_name }}</strong>
            <span>{{ rom.platform_display_name }}</span>
            <span v-if="rom.metadatum.player_count">
              {{ t("rom.players-n", { n: rom.metadatum.player_count }) }}
            </span>
            <span v-if="rom.metadatum.age_ratings.length">
              {{ rom.metadatum.age_ratings.join(" · ") }}
            </span>
          </div>
        </router-link>
      </div>
      <div
        v-if="!loading && !failed && !randomPick && total > 0"
        class="family-night__actions"
      >
        <RButton
          variant="outlined"
          :disabled="offset === 0"
          @click="loadPage(Math.max(0, offset - FAMILY_PAGE_SIZE))"
        >
          {{ t("common.previous") }}
        </RButton>
        <span aria-live="polite">
          {{ offset + 1 }}-{{ Math.min(total, offset + games.length) }} /
          {{ total }}
        </span>
        <RButton
          variant="outlined"
          :disabled="offset + FAMILY_PAGE_SIZE >= total"
          @click="loadPage(offset + FAMILY_PAGE_SIZE)"
        >
          {{ t("common.next") }}
        </RButton>
      </div>
    </template>
  </RDialog>
</template>

<style scoped>
.family-night__hint {
  color: var(--r-color-fg-muted);
  margin: 0;
}
.family-night__filters,
.family-night__results {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.family-night__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.family-night__game {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  color: var(--r-color-fg);
  text-decoration: none;
  background: var(--r-color-bg-elevated);
}
.family-night__game:hover {
  border-color: var(--r-color-brand-primary);
}
.family-night__cover {
  width: 56px;
  flex: 0 0 56px;
}
.family-night__game-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.family-night__game-info span {
  font-size: 12px;
  color: var(--r-color-fg-muted);
}
html[data-bp~="xs"] .family-night__filters,
html[data-bp~="xs"] .family-night__results {
  grid-template-columns: minmax(0, 1fr);
}
</style>
