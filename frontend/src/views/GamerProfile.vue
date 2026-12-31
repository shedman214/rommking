<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import GameSeriesTracker from "@/components/GamerProfile/GameSeriesTracker.vue";
import AscensionProgress from "@/components/Home/Widgets/AscensionProgress.vue";
import type { LeaderboardRow } from "@/components/Home/Widgets/leaderboard";
import { usePageTitle } from "@/composables/usePageTitle";
import { RAvatar, RButton, REmptyState, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import api from "@/services/api";
import wrappedApi, { type Wrapped } from "@/services/api/wrapped";
import storeAuth from "@/stores/auth";
import { toBrowserLocale } from "@/utils";
import { userAvatarUrl } from "@/utils/userAvatar";

const { t, locale } = useI18n();
usePageTitle(() => t("home.gamer-profile-title"));

const { user, scopes } = storeToRefs(storeAuth());
const userId = computed(() => user.value?.id);
const raUsername = computed(() => user.value?.ra_username);
const canReadAchievements = computed(() => scopes.value.includes("roms.read"));
const canReadPlaytime = computed(() => scopes.value.includes("roms.user.read"));
const canEditProfile = computed(() => scopes.value.includes("me.write"));
const avatar = computed(() =>
  userAvatarUrl({
    userId: userId.value,
    avatarPath: user.value?.avatar_path,
    updatedAt: user.value?.updated_at,
  }),
);
const year = new Date().getUTCFullYear();
const row = ref<LeaderboardRow | null>(null);
const activity = ref<Wrapped | null>(null);
const raLoading = ref(false);
const activityLoading = ref(false);
const raError = ref(false);
const activityError = ref(false);

// Do not retain another account's data if the account or scopes change.
watch(
  [userId, raUsername, canReadAchievements],
  async ([id, username, allowed], _, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    row.value = null;
    raError.value = false;
    raLoading.value = !!(id && username && allowed);
    if (!raLoading.value) return;
    try {
      const { data } = await api.get<LeaderboardRow[]>(
        "/achievements/leaderboard",
      );
      if (!active) return;
      row.value =
        data.find((entry) => entry.is_me && entry.user_id === id) ?? null;
      raError.value = !row.value;
    } catch {
      if (active) raError.value = true;
    } finally {
      if (active) raLoading.value = false;
    }
  },
  { immediate: true, flush: "sync" },
);

watch(
  [userId, canReadPlaytime],
  async ([id, allowed], _, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    activity.value = null;
    activityError.value = false;
    activityLoading.value = !!(id && allowed);
    if (!activityLoading.value) return;
    try {
      const result = await wrappedApi.getWrapped(year, 0);
      if (active) activity.value = result;
    } catch {
      if (active) activityError.value = true;
    } finally {
      if (active) activityLoading.value = false;
    }
  },
  { immediate: true, flush: "sync" },
);

const num = (value: number) =>
  value.toLocaleString(toBrowserLocale(locale.value));
const hours = (ms: number) =>
  (ms / 3_600_000).toLocaleString(toBrowserLocale(locale.value), {
    maximumFractionDigits: 1,
  });
const recent = computed(
  () => row.value?.recent.filter((unlock) => unlock.rom_id !== null) ?? [],
);
const achievementStats = computed(() =>
  row.value
    ? [
        {
          label: t("home.leaderboard-total"),
          value: num(row.value.unlocks_total),
        },
        {
          label: t("home.leaderboard-hardcore"),
          value: num(row.value.unlocks_hardcore),
        },
        { label: t("home.leaderboard-beaten"), value: num(row.value.beaten) },
        {
          label: t("home.leaderboard-mastered"),
          value: num(row.value.mastered),
        },
      ]
    : [],
);
const activityStats = computed(() =>
  activity.value
    ? [
        {
          label: t("wrapped.hours-played"),
          value: hours(activity.value.total_ms),
        },
        { label: t("wrapped.games-played"), value: num(activity.value.games) },
        { label: t("wrapped.sessions"), value: num(activity.value.sessions) },
        {
          label: t("wrapped.current-streak"),
          value: t(
            "wrapped.days",
            { n: activity.value.current_streak },
            activity.value.current_streak,
          ),
        },
      ]
    : [],
);
</script>

<template>
  <div v-if="user" class="r-gp">
    <header class="r-gp__hero">
      <RAvatar :image="avatar" size="64" />
      <div class="r-gp__identity">
        <h1>{{ t("home.gamer-profile-title") }}</h1>
        <h2>{{ user.username }}</h2>
        <p>{{ t("home.gamer-profile-private") }}</p>
      </div>
      <RButton
        v-if="canEditProfile"
        :to="{ name: ROUTES.USER_PROFILE, params: { user: user.id } }"
        variant="outlined"
      >
        {{ t("common.profile") }}
      </RButton>
    </header>

    <div class="r-gp__columns">
      <section v-if="canReadAchievements" class="r-gp__panel">
        <header class="r-gp__panel-head">
          <h2>{{ t("home.leaderboard-board-ra") }}</h2>
          <!-- The planner reads your own per-game data (roms.user.read). -->
          <RButton
            v-if="canReadPlaytime"
            :to="{ name: ROUTES.HUNT_PLANNER }"
            variant="outlined"
            prepend-icon="mdi-trophy-outline"
          >
            {{ t("hunt.title") }}
          </RButton>
        </header>
        <RSpinner v-if="raLoading" />
        <p v-else-if="!raUsername">{{ t("home.gamer-profile-ra-unlinked") }}</p>
        <p v-else-if="raError" role="alert">
          {{ t("home.gamer-profile-ra-unavailable") }}
        </p>
        <template v-else-if="row">
          <div class="r-gp__tiles">
            <div
              v-for="stat in achievementStats"
              :key="stat.label"
              class="r-gp__tile"
            >
              <strong>{{ stat.value }}</strong>
              <span>{{ stat.label }}</span>
            </div>
            <template v-if="row.ra">
              <div class="r-gp__tile">
                <strong>{{ num(row.ra.points_hardcore) }}</strong>
                <span>{{ t("home.leaderboard-ra-hardcore-points") }}</span>
              </div>
              <div class="r-gp__tile">
                <strong>{{ num(row.ra.true_points) }}</strong>
                <span>{{ t("home.leaderboard-ra-retropoints") }}</span>
              </div>
            </template>
          </div>
          <AscensionProgress :row="row" />
          <h3>{{ t("home.leaderboard-recent") }}</h3>
          <p v-if="!recent.length">{{ t("home.leaderboard-none") }}</p>
          <ul v-else class="r-gp__list">
            <li v-for="(unlock, index) in recent" :key="index">
              <RouterLink
                :to="{ name: ROUTES.ROM, params: { rom: unlock.rom_id } }"
                class="r-gp__item"
              >
                <img
                  v-if="unlock.badge_url"
                  :src="unlock.badge_url"
                  alt=""
                  loading="lazy"
                />
                <span class="r-gp__item-text">
                  <strong>{{ unlock.title }}</strong>
                  <span>{{ unlock.rom_name }}</span>
                </span>
              </RouterLink>
            </li>
          </ul>
        </template>
      </section>

      <section v-if="canReadPlaytime" class="r-gp__panel">
        <header class="r-gp__panel-head">
          <h2>{{ t("home.gamer-profile-year", { year }) }}</h2>
          <RButton :to="{ name: ROUTES.WRAPPED }" variant="outlined">
            {{ t("wrapped.menu") }}
          </RButton>
        </header>
        <RSpinner v-if="activityLoading" />
        <p v-else-if="activityError" role="alert">
          {{ t("home.gamer-profile-activity-unavailable") }}
        </p>
        <template v-else-if="activity">
          <div class="r-gp__tiles">
            <div
              v-for="stat in activityStats"
              :key="stat.label"
              class="r-gp__tile"
            >
              <strong>{{ stat.value }}</strong>
              <span>{{ stat.label }}</span>
            </div>
          </div>
          <REmptyState
            v-if="!activity.total_ms"
            icon="mdi-gamepad-variant-outline"
            :title="t('wrapped.empty-title')"
            :hint="t('wrapped.empty-body')"
          />
          <template v-else-if="activity.top_games.length">
            <h3>{{ t("wrapped.top-games") }}</h3>
            <ol class="r-gp__list">
              <li
                v-for="game in activity.top_games.slice(0, 3)"
                :key="game.rom.id"
              >
                <RouterLink
                  :to="{ name: ROUTES.ROM, params: { rom: game.rom.id } }"
                  class="r-gp__item"
                >
                  <img
                    v-if="game.rom.cover"
                    :src="game.rom.cover"
                    alt=""
                    loading="lazy"
                  />
                  <span class="r-gp__item-text">
                    <strong>{{ game.rom.name }}</strong>
                    <span>{{ game.rom.platform }}</span>
                  </span>
                  <span
                    >{{ hours(game.ms) }} {{ t("wrapped.hours-played") }}</span
                  >
                </RouterLink>
              </li>
            </ol>
          </template>
        </template>
      </section>
    </div>
    <GameSeriesTracker v-if="canReadAchievements && canReadPlaytime" />
  </div>
</template>

<style scoped>
.r-gp {
  max-width: 1180px;
  margin: 0 auto;
  padding: 24px;
  color: var(--r-color-fg);
}
.r-gp__hero,
.r-gp__panel {
  background: var(--r-color-panel);
  border: 1px solid var(--r-color-panel-border);
  border-radius: 12px;
  padding: 20px;
  min-width: 0;
}
.r-gp__hero,
.r-gp__panel-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
}
.r-gp__identity,
.r-gp__panel-head h2 {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.r-gp h1,
.r-gp h2,
.r-gp h3,
.r-gp p {
  margin: 0;
}
.r-gp h1 {
  font-size: 1.55rem;
}
.r-gp h2 {
  font-size: 1.2rem;
}
.r-gp h3 {
  font-size: 1rem;
}
.r-gp p,
.r-gp__tile span,
.r-gp__item-text span {
  color: var(--r-color-fg-muted);
}
.r-gp__columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
  align-items: start;
  gap: 16px;
  margin-top: 16px;
}
.r-gp__panel {
  display: grid;
  gap: 16px;
}
.r-gp__tiles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.r-gp__tile {
  display: grid;
  align-content: start;
  gap: 4px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 8px;
  background: var(--r-color-surface);
  overflow-wrap: anywhere;
}
.r-gp__tile strong {
  font-size: 1.3rem;
  font-variant-numeric: tabular-nums;
}
.r-gp__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.r-gp__item {
  display: flex;
  align-items: center;
  gap: 10px;
  color: inherit;
  padding: 8px;
  text-decoration: none;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 8px;
  overflow-wrap: anywhere;
}
.r-gp__item:hover,
.r-gp__item:focus-visible {
  background: var(--r-color-surface-hover);
}
.r-gp__item img {
  width: 40px;
  height: 48px;
  object-fit: contain;
}
.r-gp__item-text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.r-gp__item > span:last-child:not(.r-gp__item-text) {
  max-width: 35%;
  text-align: end;
}
html[data-bp~="xs"] .r-gp {
  padding: 12px;
}
html[data-bp~="xs"] .r-gp__hero,
html[data-bp~="xs"] .r-gp__panel {
  padding: 12px;
}
</style>
