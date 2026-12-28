<script setup lang="ts">
// LeaderboardWidget (rommking): this server's RetroAchievements players,
// most unlocks this week, this month or all time (a switch on the card). Built from everyone's synced
// progress; players who hide their progress are left out. Shows the top
// three, with the viewer in the last row when they rank lower. Tapping the
// list opens the full leaderboard with each player's details.
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import api from "@/services/api";
import { userAvatarUrl } from "@/utils/userAvatar";
import LeaderboardDialog from "./LeaderboardDialog.vue";
import WidgetCard from "./WidgetCard.vue";
import {
  LEADERBOARD_PERIODS,
  type LeaderboardPeriod,
  type LeaderboardRow,
  periodScore,
} from "./leaderboard";

defineOptions({ inheritAttrs: false });

const SHOWN = 3;
const { t } = useI18n();
const rows = ref<LeaderboardRow[]>([]);
const loading = ref(true);
const period = ref<LeaderboardPeriod>("month");
const details = ref(false);

onMounted(async () => {
  try {
    const { data } = await api.get<LeaderboardRow[]>(
      "/achievements/leaderboard",
    );
    rows.value = data;
  } catch {
    rows.value = [];
  } finally {
    loading.value = false;
  }
});

const score = (row: LeaderboardRow) => periodScore(row, period.value);
const PERIOD_LABEL: Record<LeaderboardPeriod, string> = {
  week: "home.widget-leaderboard-week",
  month: "home.widget-leaderboard-month",
  all: "home.widget-leaderboard-all-time",
};

const ranked = computed(() =>
  [...rows.value]
    .sort((a, b) => score(b) - score(a) || a.username.localeCompare(b.username))
    .map((row, i) => ({ row, rank: i + 1 })),
);

const shown = computed(() => {
  const top = ranked.value.slice(0, SHOWN);
  const me = ranked.value.find((r) => r.row.is_me);
  if (me && me.rank > SHOWN) top.splice(SHOWN - 1, 1, me);
  return top;
});

function tooltip(row: LeaderboardRow): string {
  return t("home.widget-leaderboard-row", {
    week: row.unlocks_week ?? 0,
    month: row.unlocks_month,
    total: row.unlocks_total,
    beaten: row.beaten,
    mastered: row.mastered,
  });
}
</script>

<template>
  <WidgetCard
    v-if="loading || rows.length"
    :title="t('home.widget-leaderboard')"
    :loading="loading"
    width="260px"
  >
    <template #action>
      <div
        class="r-widget-lb__periods"
        role="radiogroup"
        :aria-label="t('home.widget-leaderboard-period')"
      >
        <button
          v-for="p in LEADERBOARD_PERIODS"
          :key="p"
          type="button"
          role="radio"
          class="r-widget-lb__period"
          :class="{ 'r-widget-lb__period--on': period === p }"
          :aria-checked="period === p"
          @click="period = p"
        >
          {{ t(PERIOD_LABEL[p]) }}
        </button>
      </div>
    </template>
    <button
      type="button"
      class="r-widget-lb__open"
      :aria-label="t('home.leaderboard-open')"
      :title="t('home.leaderboard-open')"
      @click="details = true"
    >
      <ol class="r-widget-lb">
        <li
          v-for="{ row, rank } in shown"
          :key="row.user_id"
          class="r-widget-lb__row"
          :class="{ 'r-widget-lb__row--me': row.is_me }"
          :title="tooltip(row)"
        >
          <span class="r-widget-lb__rank">{{ rank }}</span>
          <img
            class="r-widget-lb__avatar"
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
          <span class="r-widget-lb__name">{{ row.username }}</span>
          <span class="r-widget-lb__score">
            <i class="mdi mdi-trophy" aria-hidden="true" />
            {{ score(row) }}
          </span>
        </li>
      </ol>
    </button>
    <LeaderboardDialog v-model="details" v-model:period="period" :rows="rows" />
  </WidgetCard>
</template>

<style scoped>
.r-widget-lb__periods {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: var(--r-color-surface);
}
.r-widget-lb__period {
  padding: 0 7px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--r-color-fg-muted);
  font: inherit;
  font-size: 11px;
  line-height: 18px;
  cursor: pointer;
}
.r-widget-lb__period:hover {
  color: var(--r-color-fg);
}
.r-widget-lb__period--on {
  background: var(--r-color-brand-primary);
  color: var(--r-color-brand-on-primary);
  font-weight: var(--r-font-weight-bold);
}
.r-widget-lb__period:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 1px;
}
.r-widget-lb__open {
  display: block;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: var(--r-radius-sm);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.r-widget-lb__open:hover .r-widget-lb__row {
  background: var(--r-color-surface);
}
.r-widget-lb__open:hover .r-widget-lb__row--me {
  background: var(--r-color-surface-hover);
}
.r-widget-lb__open:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 2px;
}
.r-widget-lb {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.r-widget-lb__row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 1px 4px;
  border-radius: var(--r-radius-sm);
  font-size: 13px;
  line-height: 20px;
}
.r-widget-lb__row--me {
  background: var(--r-color-surface);
}
.r-widget-lb__rank {
  width: 14px;
  flex-shrink: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--r-color-fg-faint);
}
.r-widget-lb__avatar {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  border-radius: 50%;
  object-fit: cover;
  background: var(--r-color-surface);
}
.r-widget-lb__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.r-widget-lb__score {
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  font-weight: var(--r-font-weight-bold);
  color: var(--r-color-overlay-gold);
}
</style>
