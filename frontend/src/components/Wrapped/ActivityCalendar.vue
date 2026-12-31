<script setup lang="ts">
// ActivityCalendar (rommking): one square per day of the chosen year or
// month, shaded by how long you played that day. A year is a week-per-column
// strip (scrolls sideways on phones); a month is a normal Monday-first grid
// with the day numbers. Days are UTC, the same as the rest of Wrapped.
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useBreakpoint } from "@/composables/useBreakpoint";
import { RButton } from "@/lib";
import { focusFromInput } from "@/utils/autofocus";

const props = defineProps<{
  year: number;
  /** 1-12, or 0 for the whole year. */
  month: number;
  daily: { date: string; ms: number }[];
  /** Formats a day's tooltip, e.g. "Mon 3 Mar · 1h 20m". */
  label: (date: Date, ms: number) => string;
  formatDuration: (ms: number) => string;
  labels: { selected: string; today: string; busiest: string; average: string };
}>();

interface Cell {
  key: string;
  day: number;
  level: number;
  ms: number;
  title: string;
  pad: boolean;
}

const grid = ref<HTMLElement | null>(null);
const { xs } = useBreakpoint();

function cellElement(key: string) {
  return grid.value?.querySelector<HTMLElement>(`[data-date="${key}"]`);
}

function scrollToDate(key: string) {
  const el = grid.value;
  if (!el || props.month) return;
  const cell = cellElement(key);
  if (!cell) {
    el.scrollLeft = 0;
    return;
  }
  // Scroll only the calendar, not the page; physical offsets also work in RTL.
  const viewport = el.getBoundingClientRect();
  const day = cell.getBoundingClientRect();
  el.scrollLeft +=
    day.left + day.width / 2 - (viewport.left + viewport.width / 2);
}

function scrollToToday() {
  if (xs.value) scrollToDate(new Date().toISOString().slice(0, 10));
}

onMounted(scrollToToday);
watch([() => props.year, () => props.month, xs], scrollToToday, {
  flush: "post",
});

const byDate = computed(() => new Map(props.daily.map((d) => [d.date, d.ms])));
const max = computed(() => Math.max(0, ...props.daily.map((d) => d.ms)));

function level(ms: number): number {
  if (ms <= 0 || max.value <= 0) return 0;
  return Math.min(4, Math.ceil((ms / max.value) * 4));
}

const cells = computed<Cell[]>(() => {
  const start = new Date(
    Date.UTC(props.year, props.month ? props.month - 1 : 0, 1),
  );
  const end = props.month
    ? new Date(Date.UTC(props.year, props.month, 1))
    : new Date(Date.UTC(props.year + 1, 0, 1));
  const out: Cell[] = [];
  // Pad to Monday so rows line up with weekdays.
  const lead = (start.getUTCDay() + 6) % 7;
  for (let i = 0; i < lead; i++)
    out.push({ key: `p${i}`, day: 0, level: 0, ms: 0, title: "", pad: true });
  for (let d = new Date(start); d < end; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    const ms = byDate.value.get(iso) ?? 0;
    out.push({
      key: iso,
      day: d.getUTCDate(),
      level: level(ms),
      ms,
      title: props.label(new Date(d), ms),
      pad: false,
    });
  }
  return out;
});

const days = computed(() => cells.value.filter((cell) => !cell.pad));
const today = computed(() =>
  days.value.find((cell) => cell.key === new Date().toISOString().slice(0, 10)),
);
const busiest = computed(() =>
  days.value.reduce<Cell | null>(
    (best, cell) => (cell.ms > (best?.ms ?? 0) ? cell : best),
    null,
  ),
);
const activeDayAverage = computed(() => {
  const active = days.value.filter((cell) => cell.ms > 0);
  return active.length
    ? active.reduce((sum, cell) => sum + cell.ms, 0) / active.length
    : 0;
});
const picked = ref<string | null>(null);
const selected = computed(
  () =>
    days.value.find((cell) => cell.key === picked.value) ??
    today.value ??
    busiest.value ??
    days.value[0],
);
watch([() => props.year, () => props.month], () => (picked.value = null), {
  flush: "sync",
});

function jumpTo(cell: Cell | undefined | null) {
  if (!cell) return;
  picked.value = cell.key;
  scrollToDate(cell.key);
}

async function onDayKey(event: KeyboardEvent, key: string) {
  const index = days.value.findIndex((cell) => cell.key === key);
  const weekday = (new Date(key).getUTCDay() + 6) % 7;
  const horizontal = props.month ? 1 : 7;
  const vertical = props.month ? 7 : 1;
  const rtl = grid.value && getComputedStyle(grid.value).direction === "rtl";
  let target: number;
  switch (event.key) {
    case "ArrowLeft":
      if (props.month && weekday === (rtl ? 6 : 0)) return;
      target = index + (rtl ? horizontal : -horizontal);
      break;
    case "ArrowRight":
      if (props.month && weekday === (rtl ? 0 : 6)) return;
      target = index + (rtl ? -horizontal : horizontal);
      break;
    case "ArrowUp":
      if (!props.month && weekday === 0) return;
      target = index - vertical;
      break;
    case "ArrowDown":
      if (!props.month && weekday === 6) return;
      target = index + vertical;
      break;
    case "Home":
      target = 0;
      break;
    case "End":
      target = days.value.length - 1;
      break;
    default:
      return;
  }
  const cell = days.value[target];
  if (!cell) return;
  event.preventDefault();
  picked.value = cell.key;
  await nextTick();
  focusFromInput(cellElement(cell.key));
}

defineExpose({ cells });
</script>

<template>
  <div class="r-cal" :class="month ? 'r-cal--month' : 'r-cal--year'">
    <div ref="grid" class="r-cal__grid">
      <template v-for="c in cells" :key="c.key">
        <span
          v-if="c.pad"
          class="r-cal__day r-cal__day--pad"
          aria-hidden="true"
        />
        <button
          v-else
          type="button"
          :data-date="c.key"
          class="r-cal__day"
          :class="[
            `r-cal__day--l${c.level}`,
            { 'r-cal__day--selected': selected?.key === c.key },
          ]"
          :title="c.title"
          :aria-label="c.title"
          :aria-pressed="selected?.key === c.key"
          :tabindex="selected?.key === c.key ? 0 : -1"
          @click="picked = c.key"
          @keydown="onDayKey($event, c.key)"
        >
          <template v-if="month">{{ c.day }}</template>
        </button>
      </template>
    </div>
    <div class="r-cal__details">
      <div v-if="selected" class="r-cal__selection" role="status">
        <span>{{ labels.selected }}</span>
        <strong>{{ selected.title }}</strong>
      </div>
      <div class="r-cal__actions">
        <RButton
          v-if="today"
          size="small"
          variant="outlined"
          @click="jumpTo(today)"
        >
          {{ labels.today }}
        </RButton>
        <RButton
          v-if="busiest"
          size="small"
          variant="outlined"
          :title="busiest.title"
          @click="jumpTo(busiest)"
        >
          {{ labels.busiest }}
        </RButton>
      </div>
    </div>
    <div class="r-cal__average">
      <span>{{ labels.average }}</span>
      <strong>{{ formatDuration(activeDayAverage) }}</strong>
    </div>
    <div class="r-cal__legend" aria-hidden="true">
      <span
        v-for="l in 5"
        :key="l"
        class="r-cal__day"
        :class="`r-cal__day--l${l - 1}`"
      />
    </div>
  </div>
</template>

<style scoped>
.r-cal {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.r-cal--year .r-cal__grid {
  display: grid;
  grid-template-rows: repeat(7, 12px);
  grid-auto-flow: column;
  grid-auto-columns: 12px;
  gap: 3px;
  overflow-x: auto;
  padding-bottom: 4px;
}
.r-cal--month .r-cal__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}
.r-cal__day {
  display: grid;
  place-items: center;
  border: 0;
  padding: 0;
  border-radius: 3px;
  background: color-mix(in srgb, var(--r-color-fg) 7%, transparent);
  font-size: 11px;
  color: var(--r-color-fg-secondary);
}
.r-cal--year .r-cal__grid .r-cal__day {
  width: 12px;
  height: 12px;
}
.r-cal--month .r-cal__grid .r-cal__day {
  aspect-ratio: 1;
  border-radius: 6px;
}
.r-cal__day--selected {
  box-shadow: inset 0 0 0 2px var(--r-color-fg);
}
button.r-cal__day {
  cursor: pointer;
}
.r-cal__details {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
.r-cal__selection {
  display: grid;
  gap: 4px;
}
.r-cal__selection > span {
  color: var(--r-color-fg-secondary);
  font-size: 0.85rem;
}
.r-cal__average {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--r-color-border);
}
.r-cal__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
html[data-bp~="xs"] .r-cal--year .r-cal__grid {
  grid-template-rows: repeat(7, 24px);
  grid-auto-columns: 24px;
}
html[data-bp~="xs"] .r-cal--year .r-cal__grid .r-cal__day {
  width: 24px;
  height: 24px;
}
.r-cal__day--pad {
  visibility: hidden;
}
.r-cal__day--l1 {
  background: color-mix(in srgb, var(--r-color-brand-primary) 30%, transparent);
}
.r-cal__day--l2 {
  background: color-mix(in srgb, var(--r-color-brand-primary) 55%, transparent);
}
.r-cal__day--l3 {
  background: color-mix(in srgb, var(--r-color-brand-primary) 78%, transparent);
}
.r-cal__day--l4 {
  background: var(--r-color-brand-primary);
  color: var(--r-color-fg);
}
.r-cal__day--l3,
.r-cal__day--l2 {
  color: var(--r-color-fg);
}
.r-cal__legend {
  display: flex;
  gap: 3px;
  justify-content: flex-end;
}
.r-cal__legend .r-cal__day {
  width: 10px;
  height: 10px;
}
</style>
