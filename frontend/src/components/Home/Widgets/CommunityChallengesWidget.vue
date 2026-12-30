<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type {
  RACommunityChallenge,
  RACommunityChallenges,
} from "@/__generated__";
import { RButton, RChip, RDialog, RProgressLinear, RSpinner } from "@/lib";
import api from "@/services/api";
import storeAuth from "@/stores/auth";
import { toBrowserLocale } from "@/utils";
import WidgetCard from "./WidgetCard.vue";

defineOptions({ inheritAttrs: false });

const { t, locale } = useI18n();
const authStore = storeAuth();
const isMe = (userId: number) => userId === authStore.user?.id;
// Your own unlocks in a period (0 when you have none yet).
const mine = (goal: RACommunityChallenge) =>
  goal.contributors.find((c) => isMe(c.user_id))?.unlocks ?? 0;
const summary = ref<RACommunityChallenges | null>(null);
const loading = ref(false);
const details = ref(false);

const periods = computed(() =>
  summary.value
    ? [
        {
          key: "weekly",
          label: "home.leaderboard-week",
          goal: summary.value.weekly,
        },
        {
          key: "monthly",
          label: "home.leaderboard-month",
          goal: summary.value.monthly,
        },
      ]
    : [],
);

const num = (value: number) =>
  value.toLocaleString(toBrowserLocale(locale.value));
const percent = (goal: RACommunityChallenge) =>
  Math.min(100, (goal.earned / goal.goal) * 100);
const completed = (goal: RACommunityChallenge) => goal.earned >= goal.goal;
const progressText = (goal: RACommunityChallenge) =>
  t("home.community-progress", {
    earned: num(goal.earned),
    goal: num(goal.goal),
  });
const resetDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(
    toBrowserLocale(locale.value),
    {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    },
  );

async function refresh() {
  if (loading.value) return;
  loading.value = true;
  summary.value = null;
  try {
    const { data } = await api.get<RACommunityChallenges>(
      "/achievements/community-challenges",
    );
    summary.value = data;
  } catch {
    // An unavailable response is not a zero-achievement month.
    summary.value = null;
  } finally {
    loading.value = false;
  }
}

function openDetails() {
  details.value = true;
  void refresh();
}

onMounted(refresh);
</script>

<template>
  <WidgetCard
    :title="t('home.community-challenges')"
    :loading="loading"
    width="300px"
  >
    <template #action>
      <RButton
        variant="text"
        size="small"
        icon="mdi-account-group-outline"
        :aria-label="t('home.community-open')"
        :tooltip="t('home.community-open')"
        @click="openDetails"
      />
    </template>
    <div
      v-if="summary"
      class="r-community-widget"
      role="button"
      tabindex="0"
      :title="t('home.community-open')"
      @click="openDetails"
      @keydown.enter.prevent="openDetails"
      @keydown.space.prevent="openDetails"
    >
      <div v-for="p in periods" :key="p.key" class="r-community-widget__goal">
        <div class="r-community-widget__label">
          <span>{{ t(p.label) }}</span>
          <strong>{{ progressText(p.goal) }}</strong>
        </div>
        <RProgressLinear
          :model-value="percent(p.goal)"
          :aria-label="t(p.label)"
          :aria-valuetext="progressText(p.goal)"
          :color="completed(p.goal) ? 'success' : 'primary'"
          :height="5"
        />
      </div>
    </div>
    <p v-else class="r-community-widget__empty">
      {{ t("home.community-unavailable") }}
    </p>
  </WidgetCard>
  <RDialog
    v-model="details"
    icon="mdi-account-group-outline"
    width="700"
    scroll-content
    cancelable
    :cancel-text="t('common.close')"
  >
    <template #header>{{ t("home.community-challenges") }}</template>
    <template #content>
      <div class="r-community-detail">
        <RSpinner v-if="loading" :size="28" />
        <template v-else-if="summary">
          <p class="r-community-detail__note">{{ t("home.community-desc") }}</p>
          <p class="r-community-detail__note">
            {{
              t("home.community-sharing", {
                count: num(summary.sharing_players),
              })
            }}
          </p>
          <section
            v-for="p in periods"
            :key="p.key"
            class="r-community-detail__card"
          >
            <header class="r-community-detail__header">
              <h3>{{ t(p.label) }}</h3>
              <RChip
                v-if="completed(p.goal)"
                color="success"
                size="small"
                prepend-icon="mdi-check-circle-outline"
              >
                {{ t("home.community-achieved") }}
              </RChip>
            </header>
            <div class="r-community-detail__totals">
              <strong>{{ progressText(p.goal) }}</strong>
              <span v-if="authStore.user" class="r-community-detail__mine">
                {{ t("home.community-yours", { count: num(mine(p.goal)) }) }}
              </span>
            </div>
            <RProgressLinear
              :model-value="percent(p.goal)"
              :aria-label="t(p.label)"
              :aria-valuetext="progressText(p.goal)"
              :color="completed(p.goal) ? 'success' : 'primary'"
              :height="8"
            />
            <p class="r-community-detail__note">
              {{ t("home.community-reset", { date: resetDate(p.goal.end) }) }}
            </p>
            <ol
              v-if="p.goal.contributors.length"
              class="r-community-detail__list"
            >
              <li
                v-for="(contributor, i) in p.goal.contributors"
                :key="contributor.user_id"
                :class="{ 'r-community-detail__me': isMe(contributor.user_id) }"
              >
                <span class="r-community-detail__rank">{{ num(i + 1) }}</span>
                <span class="r-community-detail__name">{{
                  contributor.username
                }}</span>
                <span
                  v-if="isMe(contributor.user_id)"
                  class="r-community-detail__you"
                  >{{ t("home.community-you") }}</span
                >
                <strong>{{ num(contributor.unlocks) }}</strong>
              </li>
            </ol>
            <p v-else class="r-community-detail__note">
              {{ t("home.community-empty") }}
            </p>
          </section>
        </template>
        <p v-else class="r-community-detail__note">
          {{ t("home.community-unavailable") }}
        </p>
      </div>
    </template>
  </RDialog>
</template>

<style scoped>
.r-community-widget {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.r-community-widget[role="button"] {
  cursor: pointer;
  border-radius: var(--r-radius-sm);
  margin: -4px;
  padding: 4px;
}
.r-community-widget[role="button"]:hover,
.r-community-widget[role="button"]:focus-visible {
  background: var(--r-color-surface);
  outline: none;
}
.r-community-widget__goal {
  display: grid;
  gap: 4px;
}
.r-community-widget__label,
.r-community-detail__header {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}
.r-community-widget__label {
  font-size: 12px;
}
.r-community-widget__label strong,
.r-community-detail strong {
  font-variant-numeric: tabular-nums;
}
.r-community-widget__empty,
.r-community-detail__note {
  color: var(--r-color-fg-muted);
  font-size: 12px;
  margin: 0;
}
.r-community-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.r-community-detail__card {
  display: grid;
  min-width: 0;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
}
.r-community-detail__header {
  flex-wrap: wrap;
}
.r-community-detail__header h3 {
  margin: 0;
  font-size: 16px;
}
.r-community-detail__list {
  display: grid;
  gap: 6px;
  padding: 0;
  margin: 0;
  list-style: none;
}
.r-community-detail__list li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 8px;
  border-radius: var(--r-radius-sm);
  background: var(--r-color-surface);
}
.r-community-detail__totals {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}
.r-community-detail__mine {
  color: var(--r-color-brand-primary);
  font-size: 13px;
  font-weight: var(--r-font-weight-bold);
}
.r-community-detail__list li.r-community-detail__me {
  outline: 1px solid var(--r-color-brand-primary);
  background: color-mix(in srgb, var(--r-color-brand-primary) 14%, transparent);
}
.r-community-detail__you {
  flex-shrink: 0;
  padding: 0 6px;
  border-radius: 99px;
  font-size: 11px;
  background: var(--r-color-brand-primary);
  color: var(--r-color-brand-on-primary);
}
.r-community-detail__rank {
  flex-shrink: 0;
  color: var(--r-color-fg-muted);
  font-variant-numeric: tabular-nums;
}
.r-community-detail__name {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
