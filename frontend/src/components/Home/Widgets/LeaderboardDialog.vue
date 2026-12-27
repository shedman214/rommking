<script setup lang="ts">
// LeaderboardDialog (rommking): the whole RetroAchievements leaderboard,
// opened from the Home "Top players" card. Every listed player with their
// totals (this month, all time, Hardcore, games, beaten, mastered) and their
// latest unlocks, each linking to the library game it was earned in.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { RDialog, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import { toBrowserLocale } from "@/utils";
import { userAvatarUrl } from "@/utils/userAvatar";
import type { LeaderboardRow } from "./leaderboard";

const props = defineProps<{ rows: LeaderboardRow[] }>();
const open = defineModel<boolean>({ required: true });
const allTime = defineModel<boolean>("allTime", { default: false });
const { t, locale } = useI18n();

const score = (row: LeaderboardRow) =>
  allTime.value ? row.unlocks_total : row.unlocks_month;

const ranked = computed(() =>
  [...props.rows]
    .sort((a, b) => score(b) - score(a) || a.username.localeCompare(b.username))
    .map((row, i) => ({ row, rank: i + 1 })),
);

function day(date: string): string {
  // RetroAchievements sends "YYYY-MM-DD HH:MM:SS"; only the day is shown.
  const d = new Date(`${date.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString(toBrowserLocale(locale.value), {
        day: "numeric",
        month: "short",
      });
}

function stats(row: LeaderboardRow) {
  return [
    {
      icon: "mdi-calendar-month-outline",
      label: t("home.leaderboard-month"),
      value: row.unlocks_month,
    },
    {
      icon: "mdi-trophy",
      label: t("home.leaderboard-total"),
      value: row.unlocks_total,
    },
    {
      icon: "mdi-fire",
      label: t("home.leaderboard-hardcore"),
      value: row.unlocks_hardcore,
    },
    {
      icon: "mdi-gamepad-variant-outline",
      label: t("home.leaderboard-games"),
      value: row.games,
    },
    {
      icon: "mdi-flag-checkered",
      label: t("home.leaderboard-beaten"),
      value: row.beaten,
    },
    {
      icon: "mdi-crown",
      label: t("home.leaderboard-mastered"),
      value: row.mastered,
    },
  ];
}
</script>

<template>
  <RDialog
    v-model="open"
    icon="mdi-podium-gold"
    width="640"
    scroll-content
    cancelable
    :cancel-text="t('common.close')"
  >
    <template #header>
      <span>{{ t("home.leaderboard-title") }}</span>
    </template>
    <template #content>
      <div class="r-lb">
        <div class="r-lb__tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="r-lb__tab"
            :class="{ 'r-lb__tab--on': !allTime }"
            :aria-selected="!allTime"
            @click="allTime = false"
          >
            {{ t("home.leaderboard-month") }}
          </button>
          <button
            type="button"
            role="tab"
            class="r-lb__tab"
            :class="{ 'r-lb__tab--on': allTime }"
            :aria-selected="allTime"
            @click="allTime = true"
          >
            {{ t("home.leaderboard-total") }}
          </button>
        </div>
        <section
          v-for="{ row, rank } in ranked"
          :key="row.user_id"
          class="r-lb__player"
          :class="{ 'r-lb__player--me': row.is_me }"
        >
          <header class="r-lb__head">
            <span class="r-lb__rank">{{ rank }}</span>
            <img
              class="r-lb__avatar"
              :src="
                userAvatarUrl({
                  userId: row.user_id,
                  avatarPath: row.avatar_path,
                  updatedAt: null,
                })
              "
              alt=""
              loading="lazy"
            />
            <span class="r-lb__name">{{ row.username }}</span>
            <span class="r-lb__score">
              <RIcon icon="mdi-trophy" size="16" />
              {{ score(row) }}
            </span>
          </header>
          <dl class="r-lb__stats">
            <div v-for="s in stats(row)" :key="s.icon" class="r-lb__stat">
              <dt>
                <RIcon :icon="s.icon" size="14" />
                {{ s.label }}
              </dt>
              <dd>{{ s.value }}</dd>
            </div>
          </dl>
          <h4 class="r-lb__subhead">
            <RIcon icon="mdi-history" size="14" />
            {{ t("home.leaderboard-recent") }}
          </h4>
          <ul v-if="row.recent.length" class="r-lb__unlocks">
            <li v-for="(u, i) in row.recent" :key="i" class="r-lb__unlock">
              <img
                v-if="u.badge_url"
                class="r-lb__badge"
                :src="u.badge_url"
                alt=""
                loading="lazy"
              />
              <span v-else class="r-lb__badge r-lb__badge--none">
                <RIcon icon="mdi-trophy-outline" size="18" />
              </span>
              <span class="r-lb__unlock-text">
                <span class="r-lb__unlock-title">
                  {{ u.title }}
                  <RIcon
                    v-if="u.hardcore"
                    icon="mdi-fire"
                    size="13"
                    class="r-lb__hc"
                    :title="t('home.leaderboard-hardcore')"
                  />
                </span>
                <router-link
                  v-if="u.rom_id"
                  class="r-lb__unlock-game"
                  :to="{
                    name: ROUTES.ROM,
                    params: { rom: u.rom_id },
                    query: { tab: 'achievements' },
                  }"
                  @click="open = false"
                >
                  {{ u.rom_name }}
                </router-link>
              </span>
              <span class="r-lb__date">{{ day(u.date) }}</span>
            </li>
          </ul>
          <p v-else class="r-lb__empty">{{ t("home.leaderboard-none") }}</p>
        </section>
      </div>
    </template>
  </RDialog>
</template>

<style scoped>
.r-lb {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.r-lb__tabs {
  display: flex;
  gap: 6px;
}
.r-lb__tab {
  padding: 6px 14px;
  border: 1px solid var(--r-color-border);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.r-lb__tab--on {
  border-color: var(--r-color-brand-primary);
  background: var(--r-color-surface);
}
.r-lb__tab:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 2px;
}
.r-lb__player {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--r-color-border);
  border-radius: 12px;
}
.r-lb__player--me {
  border-color: var(--r-color-brand-primary);
}
.r-lb__head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.r-lb__rank {
  width: 18px;
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--r-color-fg-faint);
}
.r-lb__avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
  background: var(--r-color-surface);
}
.r-lb__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: var(--r-font-weight-bold);
}
.r-lb__score {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: var(--r-font-weight-bold);
  font-variant-numeric: tabular-nums;
  color: var(--r-color-overlay-gold);
}
.r-lb__stats {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 6px;
}
.r-lb__stat {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--r-color-surface);
  font-size: 12px;
}
.r-lb__stat dt {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--r-color-fg-muted);
}
.r-lb__stat dd {
  margin: 0;
  font-weight: var(--r-font-weight-bold);
  font-variant-numeric: tabular-nums;
}
.r-lb__subhead {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: var(--r-font-weight-bold);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--r-color-fg-faint);
}
.r-lb__unlocks {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.r-lb__unlock {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.r-lb__badge {
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 6px;
  object-fit: cover;
  background: var(--r-color-surface);
}
.r-lb__badge--none {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--r-color-fg-faint);
}
.r-lb__unlock-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.r-lb__unlock-title {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}
.r-lb__hc {
  color: var(--r-color-overlay-gold);
}
.r-lb__unlock-game {
  font-size: 12px;
  color: var(--r-color-fg-muted);
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.r-lb__unlock-game:hover {
  text-decoration: underline;
}
.r-lb__date {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--r-color-fg-faint);
}
.r-lb__empty {
  margin: 0;
  font-size: 13px;
  color: var(--r-color-fg-faint);
}
</style>
