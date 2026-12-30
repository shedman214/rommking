<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RButton, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import type { SimpleRom } from "@/stores/roms";
import {
  type HuntCategory,
  type HuntMode,
  rankedHuntIds,
  visibleHuntGames,
} from "@/utils/achievementHunt";

const { t } = useI18n();
const auth = storeAuth();
const mode = ref<HuntMode>("hardcore");
const category = ref<HuntCategory>("closest");
const categories = ["closest", "fresh", "complete"] as const;
const modes = ["hardcore", "casual"] as const;
const progress = computed(() => auth.user?.ra_progression?.results);
const allowed = computed(() => auth.scopes.includes("roms.read"));
const byId = computed(
  () =>
    new Map(
      (progress.value ?? []).flatMap((game) =>
        game.rom_ra_id ? [[game.rom_ra_id, game] as const] : [],
      ),
    ),
);
const ranked = computed(() =>
  category.value === "fresh"
    ? []
    : rankedHuntIds(progress.value ?? [], mode.value, category.value),
);
const rows = ref<SimpleRom[]>([]);
const offset = ref(0);
const more = ref(false);
const loading = ref(false);
const error = ref(false);
let generation = 0;

const games = computed(() =>
  visibleHuntGames(rows.value, byId.value, mode.value, category.value),
);

async function loadMore() {
  if (
    loading.value ||
    !allowed.value ||
    !auth.user?.ra_username ||
    !progress.value
  )
    return;
  const current = generation;
  const start = offset.value;
  const fresh = category.value === "fresh";
  loading.value = true;
  error.value = false;
  try {
    const ids = ranked.value.slice(start, start + 30);
    if (!fresh && !ids.length) {
      more.value = false;
      return;
    }
    const { data } = fresh
      ? await romApi.getRoms({
          filterRA: true,
          limit: 50,
          offset: start,
          orderBy: "name",
          groupByMetaId: false,
          withCharIndex: false,
          withRomIdIndex: false,
          withTotal: true,
        })
      : await romApi.getRomsByRaIds(ids);
    if (current !== generation) return;
    rows.value = [...rows.value, ...data.items];
    offset.value = start + (fresh ? data.items.length : ids.length);
    more.value = fresh
      ? data.items.length > 0 && offset.value < (data.total ?? offset.value)
      : offset.value < ranked.value.length;
  } catch {
    if (current === generation) error.value = true;
  } finally {
    if (current === generation) loading.value = false;
  }
}

onBeforeUnmount(() => {
  generation++;
});

// Clear all previous results synchronously on account, scope, or goal changes.
watch(
  [
    () => auth.user?.id,
    () => auth.user?.ra_username,
    allowed,
    progress,
    category,
    mode,
  ],
  () => {
    generation++;
    rows.value = [];
    offset.value = 0;
    more.value = false;
    loading.value = false;
    error.value = false;
    void loadMore();
  },
  { immediate: true, flush: "sync" },
);
</script>

<template>
  <section class="r-hunt">
    <h2>{{ t("home.hunt-title") }}</h2>
    <p>{{ t("home.hunt-note") }}</p>
    <p v-if="!progress">{{ t("home.hunt-unsynced") }}</p>
    <template v-else>
      <div class="r-hunt__controls">
        <RButton
          v-for="option in modes"
          :key="option"
          :variant="mode === option ? 'flat' : 'outlined'"
          :aria-pressed="mode === option"
          @click="mode = option"
        >
          {{ t(`home.hunt-${option}`) }}
        </RButton>
      </div>
      <div class="r-hunt__controls">
        <RButton
          v-for="option in categories"
          :key="option"
          :variant="category === option ? 'flat' : 'outlined'"
          :aria-pressed="category === option"
          @click="category = option"
        >
          {{ t(`home.hunt-${option}`) }}
        </RButton>
      </div>
      <ul v-if="games.length" class="r-hunt__list">
        <li v-for="game in games" :key="game.id">
          <RouterLink
            :to="{ name: ROUTES.ROM, params: { rom: game.rom.id } }"
            class="r-hunt__game"
          >
            <span class="r-hunt__name">
              <strong>{{ game.rom.name || game.rom.fs_name }}</strong>
              <small>{{ game.rom.platform_display_name }}</small>
            </span>
            <span class="r-hunt__progress">
              {{
                t("home.leaderboard-ra-progress", {
                  earned: game.earned,
                  total: game.total,
                })
              }}
              <progress :value="game.earned" :max="game.total" />
              {{ t("home.hunt-remaining", { count: game.remaining }) }}
            </span>
          </RouterLink>
        </li>
      </ul>
      <p v-else-if="!loading && !error">{{ t("home.hunt-empty") }}</p>
      <RSpinner v-if="loading" />
      <p v-if="error" role="alert">
        {{ t("home.gamer-profile-ra-unavailable") }}
      </p>
      <RButton v-if="more || error" :disabled="loading" @click="loadMore">
        {{ t(error ? "home.hunt-retry" : "home.hunt-more") }}
      </RButton>
    </template>
  </section>
</template>

<style scoped>
.r-hunt {
  display: grid;
  gap: 12px;
  padding: 20px;
  margin-top: 16px;
  border: 1px solid var(--r-color-border);
  border-radius: 12px;
  background: var(--r-color-panel);
}
.r-hunt__controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.r-hunt__list {
  display: grid;
  gap: 8px;
  list-style: none;
  padding: 0;
}
.r-hunt__game {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--r-color-border);
  border-radius: 8px;
  color: var(--r-color-fg);
  text-decoration: none;
}
.r-hunt__game:focus-visible,
.r-hunt__game:hover {
  border-color: var(--r-color-brand-primary);
}
.r-hunt__name,
.r-hunt__progress {
  display: grid;
  gap: 4px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.r-hunt__progress {
  flex: 0 1 220px;
}
.r-hunt__progress progress {
  width: 100%;
  accent-color: var(--r-color-brand-primary);
}
html[data-bp~="xs"] .r-hunt {
  padding: 12px;
}
html[data-bp~="xs"] .r-hunt__game {
  align-items: stretch;
  flex-direction: column;
}
html[data-bp~="xs"] .r-hunt__progress {
  flex: auto;
}
</style>
