<script setup lang="ts">
// Wrapped (rommking): your playtime for a year or a month, from your own
// play sessions — total hours, games, sessions, days played, best streak,
// longest session, most-played games and platforms, and when you play.
// Stats center additions: average session, current streak, a day-by-day
// activity calendar and a time-of-day chart.
// Stacks to one column on phones; bars are plain divs (no chart library).
import { useObjectUrl } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import ActivityCalendar from "@/components/Wrapped/ActivityCalendar.vue";
import { useFetchState } from "@/composables/useFetchState";
import { usePageTitle } from "@/composables/usePageTitle";
import { RButton, REmptyState, RSelect, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import wrappedApi, { type Wrapped } from "@/services/api/wrapped";
import storeAuth from "@/stores/auth";
import { withClock } from "@/utils/clock";
import { toError } from "@/utils/toError";
import { wrappedCsv, wrappedCsvFilename } from "@/utils/wrappedCsv";

const { t, locale } = useI18n();
usePageTitle(() => t("wrapped.title"));

const thisYear = new Date().getUTCFullYear();
const year = ref(thisYear);
const month = ref(0);
const auth = storeAuth();
const owner = computed(() =>
  auth.scopes.includes("roms.user.read") ? (auth.user?.id ?? null) : null,
);
const error = ref("");
const {
  state,
  isLoading: loading,
  execute,
} = useFetchState<
  { owner: number; report: Wrapped } | null,
  [number, number, number | null]
>(
  async (y: number, m: number, id: number | null) =>
    id === null
      ? null
      : { owner: id, report: await wrappedApi.getWrapped(y, m) },
  null,
  {
    immediate: false,
    onError: (e) => {
      error.value = t("wrapped.load-error", { error: toError(e).message });
    },
  },
);
watch(
  [year, month, owner],
  ([y, m, id]) => {
    error.value = "";
    void execute(y, m, id);
  },
  { immediate: true, flush: "sync" },
);

const ownerReport = computed(() =>
  state.value && state.value.owner === owner.value ? state.value.report : null,
);
const data = computed(() => {
  const report = ownerReport.value;
  return report?.year === year.value && report.month === month.value
    ? report
    : null;
});
const exportBlob = computed(() =>
  data.value && !loading.value && !error.value
    ? new Blob([wrappedCsv(data.value)], { type: "text/csv;charset=utf-8" })
    : undefined,
);
const exportUrl = useObjectUrl(exportBlob);
const exportFilename = computed(() =>
  data.value ? wrappedCsvFilename(data.value) : undefined,
);

const yearItems = computed(() => {
  const ys = new Set<number>([
    thisYear,
    year.value,
    ...(ownerReport.value?.years ?? []),
  ]);
  return [...ys]
    .sort((a, b) => b - a)
    .map((y) => ({ title: String(y), value: y }));
});
const monthName = (i: number, style: "long" | "short" = "long") =>
  new Date(Date.UTC(2000, i, 1)).toLocaleString(
    locale.value.replace("_", "-"),
    {
      month: style,
      timeZone: "UTC",
    },
  );
const monthItems = computed(() => [
  { title: t("wrapped.whole-year"), value: 0 },
  ...Array.from({ length: 12 }, (_, i) => ({
    title: monthName(i),
    value: i + 1,
  })),
]);
// Monday-first, to match the backend's weekday() buckets.
const weekdayNames = computed(() =>
  Array.from({ length: 7 }, (_, i) =>
    new Date(Date.UTC(2024, 0, 1 + i)).toLocaleString(
      locale.value.replace("_", "-"),
      {
        weekday: "short",
        timeZone: "UTC",
      },
    ),
  ),
);

function hours(ms: number): string {
  const h = ms / 3_600_000;
  return h >= 10 ? Math.round(h).toString() : h.toFixed(1);
}
function duration(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
function pct(ms: number, max: number): string {
  return `${max > 0 ? Math.max(2, (ms / max) * 100) : 0}%`;
}

const bcp47 = () => locale.value.replace("_", "-");
function dayLabel(d: Date, ms: number): string {
  const day = d.toLocaleDateString(bcp47(), {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return `${day} · ${ms > 0 ? duration(ms) : t("wrapped.not-played")}`;
}
function hourName(h: number): string {
  return new Date(Date.UTC(2000, 0, 1, h)).toLocaleTimeString(
    bcp47(),
    withClock({ hour: "numeric", timeZone: "UTC" }),
  );
}

const empty = computed(() => !!data.value && data.value.total_ms === 0);
const topMax = computed(() => data.value?.top_games[0]?.ms ?? 0);
const platMax = computed(() => data.value?.top_platforms[0]?.ms ?? 0);
const weekMax = computed(() => Math.max(0, ...(data.value?.weekday_ms ?? [])));
const monthMax = computed(() => Math.max(0, ...(data.value?.month_ms ?? [])));
const hourMax = computed(() => Math.max(0, ...(data.value?.hour_ms ?? [])));
</script>

<template>
  <div class="r-wr">
    <header class="r-wr__head">
      <div>
        <h1>{{ t("wrapped.title") }}</h1>
        <p class="r-wr__sub">{{ t("wrapped.subtitle") }}</p>
      </div>
      <div class="r-wr__controls">
        <div class="r-wr__pick">
          <RSelect
            v-model="year"
            :items="yearItems"
            :label="t('wrapped.year')"
            variant="outlined"
            density="comfortable"
            hide-details
          />
          <RSelect
            v-model="month"
            :items="monthItems"
            :label="t('wrapped.month')"
            variant="outlined"
            density="comfortable"
            hide-details
          />
        </div>
        <RButton
          variant="outlined"
          prepend-icon="mdi-download"
          :href="exportUrl"
          :download="exportFilename"
          :disabled="!exportBlob || !exportUrl"
        >
          {{ t("wrapped.export-csv") }}
        </RButton>
      </div>
    </header>

    <p v-if="error" class="r-wr__error">{{ error }}</p>
    <div v-else-if="loading && !data" class="r-wr__loading"><RSpinner /></div>

    <REmptyState
      v-else-if="empty"
      icon="mdi-gamepad-variant-outline"
      :title="t('wrapped.empty-title')"
      :hint="t('wrapped.empty-body')"
    />

    <template v-else-if="data">
      <section class="r-wr__tiles" :class="{ 'r-wr--busy': loading }">
        <div class="r-wr__tile r-wr__tile--hero">
          <span class="r-wr__big">{{ hours(data.total_ms) }}</span>
          <span class="r-wr__lbl">{{ t("wrapped.hours-played") }}</span>
        </div>
        <div class="r-wr__tile">
          <span class="r-wr__num">{{ data.games }}</span>
          <span class="r-wr__lbl">{{ t("wrapped.games-played") }}</span>
        </div>
        <div class="r-wr__tile">
          <span class="r-wr__num">{{ data.sessions }}</span>
          <span class="r-wr__lbl">{{ t("wrapped.sessions") }}</span>
        </div>
        <div class="r-wr__tile">
          <span class="r-wr__num">{{ data.days_played }}</span>
          <span class="r-wr__lbl">{{ t("wrapped.days-played") }}</span>
        </div>
        <div class="r-wr__tile">
          <span class="r-wr__num">{{
            t("wrapped.days", { n: data.best_streak }, data.best_streak)
          }}</span>
          <span class="r-wr__lbl">{{ t("wrapped.best-streak") }}</span>
        </div>
        <div class="r-wr__tile">
          <span class="r-wr__num">{{ duration(data.avg_session_ms) }}</span>
          <span class="r-wr__lbl">{{ t("wrapped.avg-session") }}</span>
        </div>
        <div class="r-wr__tile">
          <span class="r-wr__num">{{
            t("wrapped.days", { n: data.current_streak }, data.current_streak)
          }}</span>
          <span class="r-wr__lbl">{{ t("wrapped.current-streak") }}</span>
        </div>
      </section>

      <section class="r-wr__card r-wr__activity">
        <h2>{{ t("wrapped.activity") }}</h2>
        <ActivityCalendar
          :year="data.year"
          :month="data.month"
          :daily="data.daily_ms"
          :label="dayLabel"
          :format-duration="duration"
          :labels="{
            selected: t('wrapped.selected-day'),
            today: t('wrapped.today'),
            busiest: t('wrapped.busiest-day'),
            average: t('wrapped.avg-active-day'),
          }"
        />
      </section>

      <div class="r-wr__grid">
        <section class="r-wr__card r-wr__card--games">
          <h2>{{ t("wrapped.top-games") }}</h2>
          <ol class="r-wr__games">
            <li v-for="(g, i) in data.top_games" :key="g.rom.id">
              <RouterLink
                :to="{ name: ROUTES.ROM, params: { rom: g.rom.id } }"
                class="r-wr__game"
              >
                <span class="r-wr__rank">{{ i + 1 }}</span>
                <img
                  v-if="g.rom.cover"
                  :src="g.rom.cover"
                  alt=""
                  class="r-wr__cover"
                  loading="lazy"
                />
                <span v-else class="r-wr__cover r-wr__cover--none" />
                <span class="r-wr__gtext">
                  <span class="r-wr__gname">{{ g.rom.name }}</span>
                  <span class="r-wr__gmeta">
                    {{ g.rom.platform }} ·
                    {{
                      t("wrapped.session-count", { n: g.sessions }, g.sessions)
                    }}
                  </span>
                  <span class="r-wr__bar"
                    ><span :style="{ width: pct(g.ms, topMax) }"
                  /></span>
                </span>
                <span class="r-wr__dur">{{ duration(g.ms) }}</span>
              </RouterLink>
            </li>
          </ol>
        </section>

        <div class="r-wr__side">
          <section v-if="data.longest_session?.rom" class="r-wr__card">
            <h2>{{ t("wrapped.longest-session") }}</h2>
            <RouterLink
              :to="{
                name: ROUTES.ROM,
                params: { rom: data.longest_session.rom.id },
              }"
              class="r-wr__game"
            >
              <img
                v-if="data.longest_session.rom.cover"
                :src="data.longest_session.rom.cover"
                alt=""
                class="r-wr__cover"
              />
              <span class="r-wr__gtext">
                <span class="r-wr__gname">{{
                  data.longest_session.rom.name
                }}</span>
                <span class="r-wr__gmeta">{{
                  data.longest_session.rom.platform
                }}</span>
              </span>
              <span class="r-wr__dur">{{
                duration(data.longest_session.ms)
              }}</span>
            </RouterLink>
          </section>

          <section class="r-wr__card">
            <h2>{{ t("wrapped.top-platforms") }}</h2>
            <ul class="r-wr__rows">
              <li v-for="p in data.top_platforms" :key="p.name">
                <span class="r-wr__rname">{{ p.name }}</span>
                <span class="r-wr__bar"
                  ><span :style="{ width: pct(p.ms, platMax) }"
                /></span>
                <span class="r-wr__dur">{{ duration(p.ms) }}</span>
              </li>
            </ul>
          </section>

          <section class="r-wr__card">
            <h2>{{ t("wrapped.by-weekday") }}</h2>
            <div class="r-wr__cols">
              <div
                v-for="(ms, i) in data.weekday_ms"
                :key="i"
                class="r-wr__col"
              >
                <span class="r-wr__colbar"
                  ><span :style="{ height: pct(ms, weekMax) }"
                /></span>
                <span class="r-wr__collbl">{{ weekdayNames[i] }}</span>
              </div>
            </div>
          </section>

          <section class="r-wr__card">
            <h2>{{ t("wrapped.by-hour") }}</h2>
            <div class="r-wr__cols r-wr__cols--24">
              <div
                v-for="(ms, h) in data.hour_ms"
                :key="h"
                class="r-wr__col"
                :title="`${hourName(h)} · ${duration(ms)}`"
              >
                <span class="r-wr__colbar"
                  ><span :style="{ height: pct(ms, hourMax) }"
                /></span>
                <span class="r-wr__collbl">{{
                  h % 6 === 0 ? hourName(h) : ""
                }}</span>
              </div>
            </div>
          </section>

          <section v-if="!data.month" class="r-wr__card">
            <h2>{{ t("wrapped.by-month") }}</h2>
            <div class="r-wr__cols r-wr__cols--12">
              <button
                v-for="(ms, i) in data.month_ms"
                :key="i"
                type="button"
                class="r-wr__col"
                :title="`${monthName(i)} · ${duration(ms)}`"
                @click="month = i + 1"
              >
                <span class="r-wr__colbar"
                  ><span :style="{ height: pct(ms, monthMax) }"
                /></span>
                <span class="r-wr__collbl">{{
                  monthName(i, "short").slice(0, 3)
                }}</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.r-wr {
  padding: 24px var(--r-row-pad, 24px) 40px;
  max-width: 1200px;
  margin: 0 auto;
}
.r-wr__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.r-wr__head h1 {
  margin: 0;
  font-size: 26px;
}
.r-wr__sub {
  margin: 4px 0 0;
  color: var(--r-color-fg-secondary);
}
.r-wr__controls {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}
.r-wr__pick {
  display: flex;
  gap: 10px;
  min-width: 320px;
}
.r-wr__pick > * {
  flex: 1;
}
.r-wr__error {
  color: var(--r-color-danger);
}
.r-wr__loading {
  display: grid;
  place-items: center;
  padding: 60px 0;
}
.r-wr--busy {
  opacity: 0.6;
}
.r-wr__tiles {
  display: grid;
  grid-template-columns: 2fr repeat(6, 1fr);
  gap: 12px;
  margin-bottom: 16px;
}
.r-wr__tile {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
  padding: 16px;
  border-radius: 14px;
  background: var(--r-color-surface);
  min-width: 0;
}
.r-wr__tile--hero {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--r-color-brand-primary) 55%, transparent),
    color-mix(in srgb, var(--r-color-brand-primary) 15%, transparent)
  );
}
.r-wr__big {
  font-size: 48px;
  font-weight: 800;
  line-height: 1;
}
.r-wr__num {
  font-size: 26px;
  font-weight: 700;
  line-height: 1.1;
}
.r-wr__lbl {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--r-color-fg-secondary);
}
.r-wr__grid {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 16px;
}
.r-wr__side {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.r-wr__card {
  padding: 16px;
  border-radius: 14px;
  background: var(--r-color-surface);
  min-width: 0;
}
.r-wr__card h2 {
  margin: 0 0 12px;
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--r-color-fg-secondary);
}
.r-wr__games,
.r-wr__rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.r-wr__game {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px;
  border-radius: 10px;
  color: inherit;
  text-decoration: none;
  min-height: 44px;
}
.r-wr__game:hover {
  background: var(--r-color-surface-hover);
}
.r-wr__rank {
  width: 20px;
  text-align: right;
  font-weight: 700;
  color: var(--r-color-fg-secondary);
  flex: none;
}
.r-wr__cover {
  width: 44px;
  height: 58px;
  object-fit: cover;
  border-radius: 6px;
  flex: none;
}
.r-wr__cover--none {
  background: var(--r-color-surface);
}
.r-wr__gtext {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}
.r-wr__gname {
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.r-wr__gmeta {
  font-size: 12px;
  color: var(--r-color-fg-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.r-wr__dur {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  flex: none;
}
.r-wr__bar {
  display: block;
  height: 6px;
  border-radius: 99px;
  background: color-mix(in srgb, var(--r-color-fg) 8%, transparent);
  overflow: hidden;
}
.r-wr__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--r-color-brand-primary);
}
.r-wr__rows li {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  min-height: 28px;
}
.r-wr__rname {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.r-wr__cols {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
  height: 120px;
}
.r-wr__cols--12 {
  grid-template-columns: repeat(12, 1fr);
}
/* 24 hour bars: labels every 6 hours may be wider than one bar. */
.r-wr__cols--24 {
  grid-template-columns: repeat(24, 1fr);
  gap: 2px;
}
.r-wr__cols--24 .r-wr__collbl {
  overflow: visible;
  max-width: none;
  min-height: 14px;
}
.r-wr__activity {
  margin-bottom: 16px;
}
.r-wr__col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
}
button.r-wr__col {
  cursor: pointer;
}
.r-wr__colbar {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: flex-end;
  border-radius: 6px;
  background: color-mix(in srgb, var(--r-color-fg) 5%, transparent);
  overflow: hidden;
}
.r-wr__colbar > span {
  display: block;
  width: 100%;
  background: var(--r-color-brand-primary);
  border-radius: 6px 6px 0 0;
}
.r-wr__collbl {
  font-size: 11px;
  color: var(--r-color-fg-secondary);
  white-space: nowrap;
  overflow: hidden;
  max-width: 100%;
}

html[data-bp~="md-and-down"] .r-wr__tiles {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
html[data-bp~="md-and-down"] .r-wr__tile--hero {
  grid-column: span 3;
}
html[data-bp~="md-and-down"] .r-wr__grid {
  grid-template-columns: minmax(0, 1fr);
}

html[data-bp~="sm-and-down"] .r-wr {
  padding: 16px 16px 96px;
}
html[data-bp~="sm-and-down"] .r-wr__head {
  flex-direction: column;
  align-items: stretch;
}
html[data-bp~="sm-and-down"] .r-wr__controls {
  align-items: stretch;
}
html[data-bp~="sm-and-down"] .r-wr__pick {
  min-width: 0;
}
html[data-bp~="sm-and-down"] .r-wr__tiles {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
html[data-bp~="sm-and-down"] .r-wr__tile--hero {
  grid-column: 1 / -1;
}
html[data-bp~="sm-and-down"] .r-wr__grid {
  grid-template-columns: minmax(0, 1fr);
}
</style>
