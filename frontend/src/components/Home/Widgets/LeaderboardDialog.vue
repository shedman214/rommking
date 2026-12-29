<script setup lang="ts">
// LeaderboardDialog (rommking): the whole RetroAchievements leaderboard,
// opened from the Home "Top players" card. Every listed player with their
// totals (this week, this month, all time, Hardcore, games, beaten, mastered), their
// RetroAchievements profile (points, member since, what they played last,
// last games with progress, their RA picture when it differs from the RomKing
// one) and their latest unlocks, each linking to the library game.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RDialog, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import api from "@/services/api";
import { toBrowserLocale } from "@/utils";
import { userAvatarUrl } from "@/utils/userAvatar";
import AscensionProgress from "./AscensionProgress.vue";
import {
  LEADERBOARD_PERIODS,
  type LeaderboardPeriod,
  type LeaderboardProfile,
  type LeaderboardRecentGame,
  type LeaderboardRow,
  periodScore,
  type RATopUser,
} from "./leaderboard";

const props = defineProps<{ rows: LeaderboardRow[] }>();
const open = defineModel<boolean>({ required: true });
const period = defineModel<LeaderboardPeriod>("period", { default: "month" });
const { t, locale } = useI18n();

const score = (row: LeaderboardRow) => periodScore(row, period.value);
const PERIOD_LABEL: Record<LeaderboardPeriod, string> = {
  week: "home.leaderboard-week",
  month: "home.leaderboard-month",
  all: "home.leaderboard-total",
};

const viewer = computed(() => props.rows.find((row) => row.is_me));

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

function monthYear(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString(toBrowserLocale(locale.value), {
        month: "short",
        year: "numeric",
      });
}

const num = (value: number) =>
  value.toLocaleString(toBrowserLocale(locale.value));

const percent = (game: LeaderboardRecentGame) =>
  game.achievements_total
    ? Math.round((100 * game.achievements_earned) / game.achievements_total)
    : 0;

// The game the player played last, as a 0- or 1-item list for v-for.
const lastPlayed = (row: LeaderboardRow): LeaderboardRecentGame[] =>
  row.ra?.recently_played.slice(0, 1) ?? [];

const online = (ra: LeaderboardProfile) =>
  ra.status?.toLowerCase() === "online";

// Which board: RomKing players only, or how they compare on RetroAchievements.
const board = ref<"romking" | "ra">("romking");
const top = ref<RATopUser[] | null>(null);
const topFailed = ref(false);

async function loadTop() {
  if (top.value !== null) return;
  topFailed.value = false;
  try {
    const { data } = await api.get<RATopUser[]>(
      "/achievements/leaderboard/retroachievements",
    );
    top.value = data;
  } catch {
    topFailed.value = true;
  }
}
watch(board, (b) => {
  if (b === "ra") void loadTop();
});

// RomKing players with an RA profile, most Hardcore points first, then casual.
const raPlayers = computed(() =>
  props.rows
    .filter((row) => row.ra)
    .sort(
      (a, b) =>
        (b.ra?.points_hardcore ?? 0) - (a.ra?.points_hardcore ?? 0) ||
        (b.ra?.points_softcore ?? 0) - (a.ra?.points_softcore ?? 0) ||
        a.username.localeCompare(b.username),
    ),
);

function rankText(ra: LeaderboardProfile): string {
  return ra.rank
    ? t("home.leaderboard-ra-rank", {
        rank: num(ra.rank),
        total: num(ra.total_ranked ?? 0),
      })
    : t("home.leaderboard-ra-unranked");
}

function stats(row: LeaderboardRow) {
  return [
    {
      icon: "mdi-calendar-week-outline",
      label: t("home.leaderboard-week"),
      value: row.unlocks_week ?? 0,
    },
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
    width="1180"
    scroll-content
    cancelable
    :cancel-text="t('common.close')"
  >
    <template #header>
      <span>{{ t("home.leaderboard-title") }}</span>
    </template>
    <template #content>
      <div class="r-lb">
        <div class="r-lb__tabs r-lb__boards" role="tablist">
          <button
            type="button"
            role="tab"
            class="r-lb__tab"
            :class="{ 'r-lb__tab--on': board === 'romking' }"
            :aria-selected="board === 'romking'"
            @click="board = 'romking'"
          >
            <RIcon icon="mdi-account-group" size="15" />
            {{ t("home.leaderboard-board-romking") }}
          </button>
          <button
            type="button"
            role="tab"
            class="r-lb__tab"
            :class="{ 'r-lb__tab--on': board === 'ra' }"
            :aria-selected="board === 'ra'"
            @click="board = 'ra'"
          >
            <RIcon icon="mdi-earth" size="15" />
            {{ t("home.leaderboard-board-ra") }}
          </button>
        </div>
        <template v-if="board === 'romking'">
          <AscensionProgress v-if="viewer" :row="viewer" />
          <div class="r-lb__tabs" role="tablist">
            <button
              v-for="p in LEADERBOARD_PERIODS"
              :key="p"
              type="button"
              role="tab"
              class="r-lb__tab"
              :class="{ 'r-lb__tab--on': period === p }"
              :aria-selected="period === p"
              @click="period = p"
            >
              {{ t(PERIOD_LABEL[p]) }}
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
              <img
                v-if="row.ra?.user_pic_url"
                class="r-lb__avatar r-lb__avatar--ra"
                :src="row.ra.user_pic_url"
                :alt="t('home.leaderboard-ra-picture')"
                :title="t('home.leaderboard-ra-picture')"
                loading="lazy"
                referrerpolicy="no-referrer"
              />
              <span class="r-lb__who">
                <span class="r-lb__name">{{ row.username }}</span>
                <a
                  v-if="row.ra"
                  class="r-lb__ra-user"
                  :href="row.ra.profile_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  :title="t('home.leaderboard-ra-open')"
                >
                  <RIcon icon="mdi-trophy-variant-outline" size="12" />
                  {{ row.ra.user }}
                  <span
                    v-if="online(row.ra)"
                    class="r-lb__online"
                    :title="t('home.leaderboard-ra-online')"
                  />
                </a>
              </span>
              <span class="r-lb__score">
                <RIcon icon="mdi-trophy" size="16" />
                {{ score(row) }}
              </span>
            </header>
            <div class="r-lb__cols">
              <div class="r-lb__col">
                <div v-if="row.ra" class="r-lb__ra">
                  <span class="r-lb__chip">
                    <RIcon icon="mdi-star-four-points-outline" size="14" />
                    {{ t("home.leaderboard-ra-casual") }}
                    <b>{{ num(row.ra.points_softcore) }}</b>
                  </span>
                  <span class="r-lb__chip">
                    <RIcon icon="mdi-fire" size="14" />
                    {{ t("home.leaderboard-ra-hardcore-points") }}
                    <b>{{ num(row.ra.points_hardcore) }}</b>
                  </span>
                  <span v-if="row.ra.member_since" class="r-lb__chip">
                    <RIcon icon="mdi-account-clock-outline" size="14" />
                    {{
                      t("home.leaderboard-ra-member-since", {
                        date: monthYear(row.ra.member_since),
                      })
                    }}
                  </span>
                </div>
                <div
                  v-for="last in lastPlayed(row)"
                  :key="last.ra_id"
                  class="r-lb__playing"
                >
                  <img
                    v-if="last.icon_url"
                    class="r-lb__badge"
                    :src="last.icon_url"
                    alt=""
                    loading="lazy"
                  />
                  <span class="r-lb__unlock-text">
                    <span class="r-lb__playing-label">
                      <RIcon icon="mdi-controller" size="13" />
                      {{ t("home.leaderboard-ra-playing") }}
                      <template v-if="row.ra?.rich_presence_date">
                        · {{ day(row.ra.rich_presence_date) }}
                      </template>
                    </span>
                    <span class="r-lb__unlock-title">{{ last.title }}</span>
                    <span v-if="row.ra?.rich_presence" class="r-lb__presence">
                      {{ row.ra.rich_presence }}
                    </span>
                  </span>
                </div>
                <dl class="r-lb__stats">
                  <div v-for="s in stats(row)" :key="s.icon" class="r-lb__stat">
                    <dt>
                      <RIcon :icon="s.icon" size="14" />
                      {{ s.label }}
                    </dt>
                    <dd>{{ s.value }}</dd>
                  </div>
                </dl>
              </div>
              <div class="r-lb__col">
                <template v-if="row.ra && row.ra.recently_played.length">
                  <h4 class="r-lb__subhead">
                    <RIcon icon="mdi-gamepad-variant-outline" size="14" />
                    {{ t("home.leaderboard-ra-games") }}
                  </h4>
                  <ul class="r-lb__unlocks">
                    <li
                      v-for="g in row.ra.recently_played"
                      :key="g.ra_id"
                      class="r-lb__unlock"
                    >
                      <img
                        v-if="g.icon_url"
                        class="r-lb__badge"
                        :src="g.icon_url"
                        alt=""
                        loading="lazy"
                      />
                      <span v-else class="r-lb__badge r-lb__badge--none">
                        <RIcon icon="mdi-gamepad-variant-outline" size="18" />
                      </span>
                      <span class="r-lb__unlock-text">
                        <router-link
                          v-if="g.rom_id"
                          class="r-lb__unlock-title r-lb__game-link"
                          :to="{
                            name: ROUTES.ROM,
                            params: { rom: g.rom_id },
                            query: { tab: 'achievements' },
                          }"
                          @click="open = false"
                        >
                          {{ g.title }}
                        </router-link>
                        <span v-else class="r-lb__unlock-title">{{
                          g.title
                        }}</span>
                        <span class="r-lb__unlock-game">
                          <template v-if="g.console"
                            >{{ g.console }} ·
                          </template>
                          {{
                            t("home.leaderboard-ra-progress", {
                              earned: g.achievements_earned,
                              total: g.achievements_total,
                            })
                          }}
                        </span>
                        <span
                          class="r-lb__bar"
                          role="progressbar"
                          :aria-valuenow="percent(g)"
                          aria-valuemin="0"
                          aria-valuemax="100"
                        >
                          <span
                            class="r-lb__bar-fill"
                            :style="{ width: `${percent(g)}%` }"
                          />
                        </span>
                      </span>
                      <span class="r-lb__date r-lb__pct"
                        >{{ percent(g) }}%</span
                      >
                    </li>
                  </ul>
                </template>
                <h4 class="r-lb__subhead">
                  <RIcon icon="mdi-history" size="14" />
                  {{ t("home.leaderboard-recent") }}
                </h4>
                <ul v-if="row.recent.length" class="r-lb__unlocks">
                  <li
                    v-for="(u, i) in row.recent"
                    :key="i"
                    class="r-lb__unlock"
                  >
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
                <p v-else class="r-lb__empty">
                  {{ t("home.leaderboard-none") }}
                </p>
              </div>
            </div>
          </section>
        </template>
        <template v-else>
          <p class="r-lb__note">{{ t("home.leaderboard-ra-note") }}</p>
          <h4 class="r-lb__subhead">
            <RIcon icon="mdi-account-group" size="14" />
            {{ t("home.leaderboard-ra-players") }}
          </h4>
          <ul class="r-lb__ra-list">
            <li
              v-for="(row, i) in raPlayers"
              :key="row.user_id"
              class="r-lb__ra-row"
              :class="{ 'r-lb__player--me': row.is_me }"
            >
              <span class="r-lb__head">
                <span class="r-lb__rank">{{ i + 1 }}</span>
                <img
                  class="r-lb__avatar"
                  :src="
                    row.ra?.user_pic_url ||
                    userAvatarUrl({
                      userId: row.user_id,
                      avatarPath: row.avatar_path,
                      updatedAt: null,
                    })
                  "
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
                <span class="r-lb__who">
                  <span class="r-lb__name">{{ row.username }}</span>
                  <a
                    v-if="row.ra"
                    class="r-lb__ra-user"
                    :href="row.ra.profile_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    :title="t('home.leaderboard-ra-open')"
                  >
                    <RIcon icon="mdi-trophy-variant-outline" size="12" />
                    {{ row.ra.user }}
                  </a>
                </span>
              </span>
              <span v-if="row.ra" class="r-lb__ra-cells">
                <span class="r-lb__chip">
                  <RIcon icon="mdi-fire" size="14" />
                  {{ t("home.leaderboard-ra-hardcore-points") }}
                  <b>{{ num(row.ra.points_hardcore) }}</b>
                </span>
                <span class="r-lb__chip">
                  <RIcon icon="mdi-star-four-points-outline" size="14" />
                  {{ t("home.leaderboard-ra-casual") }}
                  <b>{{ num(row.ra.points_softcore) }}</b>
                </span>
                <span class="r-lb__chip r-lb__chip--rank">
                  <RIcon icon="mdi-earth" size="14" />
                  {{ rankText(row.ra) }}
                </span>
              </span>
            </li>
          </ul>
          <p v-if="!raPlayers.length" class="r-lb__empty">
            {{ t("home.leaderboard-none") }}
          </p>
          <h4 class="r-lb__subhead">
            <RIcon icon="mdi-podium-gold" size="14" />
            {{ t("home.leaderboard-ra-top") }}
          </h4>
          <p v-if="topFailed" class="r-lb__empty">
            {{ t("home.leaderboard-ra-unavailable") }}
          </p>
          <ul v-else-if="top" class="r-lb__ra-list">
            <li v-for="u in top" :key="u.user" class="r-lb__ra-row">
              <span class="r-lb__head">
                <span class="r-lb__rank">{{ u.rank }}</span>
                <img
                  v-if="u.user_pic_url"
                  class="r-lb__avatar"
                  :src="u.user_pic_url"
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
                <span class="r-lb__who">
                  <a
                    class="r-lb__name r-lb__game-link"
                    :href="u.profile_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    :title="t('home.leaderboard-ra-open')"
                  >
                    {{ u.user }}
                  </a>
                </span>
              </span>
              <span class="r-lb__ra-cells">
                <span class="r-lb__chip">
                  <RIcon icon="mdi-fire" size="14" />
                  {{ t("home.leaderboard-ra-hardcore-points") }}
                  <b>{{ num(u.points_hardcore) }}</b>
                </span>
                <span class="r-lb__chip">
                  <RIcon icon="mdi-star-circle-outline" size="14" />
                  {{ t("home.leaderboard-ra-retropoints") }}
                  <b>{{ num(u.true_points) }}</b>
                </span>
              </span>
            </li>
          </ul>
        </template>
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
.r-lb__cols,
.r-lb__col {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
/* Wide screens: profile + totals on the left, games + unlocks on the right. */
html[data-bp~="md-and-up"] .r-lb__cols {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
  align-items: start;
  column-gap: 24px;
}
.r-lb__boards .r-lb__tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: var(--r-font-weight-bold);
}
.r-lb__note {
  margin: 0;
  font-size: 12px;
  color: var(--r-color-fg-muted);
}
.r-lb__ra-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.r-lb__ra-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding: 10px 12px;
  border: 1px solid var(--r-color-border);
  border-radius: 12px;
}
.r-lb__ra-row .r-lb__head {
  flex: 1 1 220px;
}
.r-lb__ra-cells {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
html[data-bp~="sm-and-down"] .r-lb__ra-cells {
  width: 100%;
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
.r-lb__avatar--ra {
  margin-left: -4px;
  box-shadow: 0 0 0 2px var(--r-color-overlay-gold);
}
.r-lb__who {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.r-lb__ra-user {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: flex-start;
  max-width: 100%;
  font-size: 12px;
  color: var(--r-color-fg-muted);
  text-decoration: none;
}
.r-lb__ra-user:hover {
  text-decoration: underline;
}
.r-lb__online {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--r-color-success);
}
.r-lb__ra {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.r-lb__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--r-color-surface);
  font-size: 12px;
  color: var(--r-color-fg-muted);
}
.r-lb__chip b {
  color: var(--r-color-overlay-gold);
  font-variant-numeric: tabular-nums;
}
.r-lb__playing {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 8px;
  border-radius: 8px;
  background: var(--r-color-surface);
}
.r-lb__playing-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--r-color-fg-faint);
}
.r-lb__presence {
  font-size: 12px;
  color: var(--r-color-fg-muted);
  overflow-wrap: anywhere;
}
.r-lb__game-link {
  color: inherit;
  text-decoration: none;
}
.r-lb__game-link:hover {
  text-decoration: underline;
}
.r-lb__bar {
  display: block;
  height: 4px;
  margin-top: 4px;
  border-radius: 2px;
  background: var(--r-color-surface);
  overflow: hidden;
}
.r-lb__bar-fill {
  display: block;
  height: 100%;
  background: var(--r-color-overlay-gold);
}
.r-lb__name {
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
.r-lb__pct {
  min-width: 4ch;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.r-lb__empty {
  margin: 0;
  font-size: 13px;
  color: var(--r-color-fg-faint);
}
</style>
