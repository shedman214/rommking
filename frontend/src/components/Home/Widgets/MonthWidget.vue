<script setup lang="ts">
// rommking: MonthWidget: your playtime so far this month, with the game you
// played most, from the same play sessions as the Wrapped page it links to.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import GameCover from "@/components/shared/GameCover.vue";
import { useFetchState } from "@/composables/useFetchState";
import { RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import wrappedApi, { type Wrapped } from "@/services/api/wrapped";
import WidgetCard from "./WidgetCard.vue";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const now = new Date();

const { state: month, isLoading: loading } = useFetchState<Wrapped | null>(
  () => wrappedApi.getWrapped(now.getUTCFullYear(), now.getUTCMonth() + 1),
  null,
);

const top = computed(() => month.value?.top_games[0] ?? null);

/** Minutes under an hour, then hours and minutes ("45m", "3h 20m"). */
function duration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
</script>

<template>
  <WidgetCard
    :title="t('home.widget-month')"
    :loading="loading"
    width="260px"
  >
    <router-link
      class="r-widget-month__body"
      :to="{ name: ROUTES.WRAPPED }"
      :title="t('home.widget-month-open')"
    >
      <template v-if="month && month.total_ms > 0">
        <GameCover
          v-if="top"
          :rom="null"
          :cover-src="top.rom.cover ?? undefined"
          :title="top.rom.name"
          class="r-widget-month__cover"
        />
        <div class="r-widget-month__info">
          <div class="r-widget-month__total">
            {{ duration(month.total_ms) }}
          </div>
          <div class="r-widget-month__row">
            <RIcon icon="mdi-calendar-check" size="12" />
            {{ t("home.widget-month-days", { count: month.days_played }) }}
          </div>
          <div v-if="top" class="r-widget-month__row r-widget-month__top">
            <RIcon icon="mdi-crown" size="12" />
            <span class="r-widget-month__ellipsis">{{ top.rom.name }}</span>
          </div>
        </div>
      </template>
      <div v-else class="r-widget-month__empty">
        <RIcon icon="mdi-controller" size="20" />
        {{ t("home.widget-month-empty") }}
      </div>
    </router-link>
  </WidgetCard>
</template>

<style scoped>
.r-widget-month__body {
  display: flex;
  gap: 10px;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: inherit;
  text-decoration: none;
  border-radius: var(--r-radius-sm);
}

.r-widget-month__body .r-widget-month__cover {
  height: 70px;
  width: auto;
  flex-shrink: 0;
  --r-cover-radius: var(--r-radius-sm);
}

.r-widget-month__info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.r-widget-month__total {
  font-size: 20px;
  font-weight: var(--r-font-weight-bold);
  line-height: 1.1;
  color: var(--r-color-fg);
  font-variant-numeric: tabular-nums;
  transition: color var(--r-motion-fast) var(--r-motion-ease-out);
}

html:not([data-input="pad"]) .r-widget-month__body:hover .r-widget-month__total,
.r-widget-month__body:focus-visible .r-widget-month__total {
  color: var(--r-color-brand-primary);
}

.r-widget-month__row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 11px;
  color: var(--r-color-fg-muted);
}

.r-widget-month__top {
  margin-top: auto;
}

.r-widget-month__ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.r-widget-month__empty {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--r-color-fg-muted);
}
</style>
