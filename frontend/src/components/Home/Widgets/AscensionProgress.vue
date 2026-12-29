<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { RChip, RProgressLinear } from "@/lib";
import { toBrowserLocale } from "@/utils";
import {
  ascensionProgress,
  WEEKLY_GOAL,
  XP_PER_ACHIEVEMENT,
  XP_PER_LEVEL,
} from "./ascension";
import type { LeaderboardRow } from "./leaderboard";

const props = defineProps<{ row: LeaderboardRow }>();
const { t, locale } = useI18n();
const progress = computed(() => ascensionProgress(props.row));
const num = (value: number) =>
  value.toLocaleString(toBrowserLocale(locale.value));
</script>

<template>
  <section
    v-if="row.is_me"
    class="r-ascension"
    :aria-label="t('home.ascension-title')"
  >
    <header class="r-ascension__head">
      <h3>{{ t("home.ascension-title") }}</h3>
      <RChip color="primary" size="small" prepend-icon="mdi-crown">
        {{ t("home.ascension-level", { level: num(progress.level) }) }}
      </RChip>
    </header>
    <div class="r-ascension__grid">
      <div class="r-ascension__card">
        <strong>
          {{
            t("home.ascension-xp", {
              xp: num(progress.xp),
              remaining: num(progress.remainingXp),
            })
          }}
        </strong>
        <RProgressLinear
          :model-value="progress.levelPercent"
          :aria-label="t('home.ascension-level', { level: num(progress.level) })"
          :height="8"
        />
      </div>
      <div v-if="progress.weekly !== null" class="r-ascension__card">
        <strong>{{ t("home.ascension-weekly") }}</strong>
        <span>
          {{
            t("home.ascension-weekly-progress", {
              earned: num(progress.weekly),
              goal: num(WEEKLY_GOAL),
            })
          }}
        </span>
        <RProgressLinear
          :model-value="progress.weeklyPercent"
          :aria-label="t('home.ascension-weekly')"
          :color="progress.weeklyComplete ? 'success' : 'primary'"
          :height="8"
        />
      </div>
    </div>
    <div
      v-if="
        progress.firstAchievement ||
        progress.firstMastery ||
        progress.weeklyComplete
      "
      class="r-ascension__badges"
    >
      <RChip
        v-if="progress.firstAchievement"
        size="small"
        prepend-icon="mdi-trophy-outline"
      >
        {{ t("home.ascension-first-achievement") }}
      </RChip>
      <RChip
        v-if="progress.firstMastery"
        size="small"
        prepend-icon="mdi-crown"
      >
        {{ t("home.ascension-first-mastery") }}
      </RChip>
      <RChip
        v-if="progress.weeklyComplete"
        size="small"
        color="success"
        prepend-icon="mdi-check-circle-outline"
      >
        {{ t("home.ascension-weekly-complete") }}
      </RChip>
    </div>
    <p class="r-ascension__note">
      {{
        t("home.ascension-note", {
          xpPerAchievement: XP_PER_ACHIEVEMENT,
          xpPerLevel: XP_PER_LEVEL,
        })
      }}
    </p>
  </section>
</template>

<style scoped>
.r-ascension {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--r-color-brand-primary);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
}
.r-ascension__head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
}
.r-ascension__head h3 {
  margin: 0;
  font-size: 16px;
}
.r-ascension__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
  gap: 12px;
}
.r-ascension__card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 8px;
  padding: 12px;
  border-radius: var(--r-radius-md);
  background: var(--r-color-surface);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.r-ascension__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.r-ascension__note {
  margin: 0;
  font-size: 12px;
  color: var(--r-color-fg-muted);
}
</style>
