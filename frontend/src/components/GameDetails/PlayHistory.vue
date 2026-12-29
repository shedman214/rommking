<script setup lang="ts">
// PlayHistory (rommking): your sessions with this game: total time, how many
// sessions, first and last played, and the most recent sessions. Replays of a
// finished game show up here instead of changing the game's status.
import { computed, ref, watch } from "vue";
import type { PlaySessionSchema } from "@/__generated__";
import { RIcon } from "@/lib";
import api from "@/services/api";
import { withClock } from "@/utils/clock";

const props = defineProps<{ romId: number }>();
const SHOWN = 8;

const sessions = ref<PlaySessionSchema[]>([]);
const loaded = ref(false);
const expanded = ref(false);

watch(
  () => props.romId,
  async (id) => {
    loaded.value = false;
    sessions.value = [];
    try {
      const { data } = await api.get<PlaySessionSchema[]>(
        `/roms/${id}/play-history`,
      );
      if (props.romId !== id) return;
      sessions.value = [...data].sort(
        (a, b) => Date.parse(b.start_time) - Date.parse(a.start_time),
      );
    } catch {
      // Without access to the list the card just stays hidden.
    } finally {
      if (props.romId === id) loaded.value = true;
    }
  },
  { immediate: true },
);

const totalMs = computed(() =>
  sessions.value.reduce((sum, s) => sum + (s.duration_ms || 0), 0),
);
const first = computed(() => sessions.value.at(-1)?.start_time ?? null);
const last = computed(() => sessions.value[0]?.end_time ?? null);
const shown = computed(() =>
  expanded.value ? sessions.value : sessions.value.slice(0, SHOWN),
);

function duration(ms: number): string {
  const mins = Math.round(ms / 60000);
  if (mins < 1) return "under a minute";
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
function when(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString(
    undefined,
    withClock({ dateStyle: "medium", timeStyle: "short" }),
  );
}
function day(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" });
}
</script>

<template>
  <section
    v-if="loaded && sessions.length"
    class="r-playhist"
    aria-labelledby="r-playhist-title"
  >
    <h3 id="r-playhist-title" class="r-playhist__title">
      <RIcon icon="mdi-history" size="18" />
      Play history
    </h3>
    <dl class="r-playhist__stats">
      <div>
        <dt>Total time</dt>
        <dd>{{ duration(totalMs) }}</dd>
      </div>
      <div>
        <dt>Sessions</dt>
        <dd>{{ sessions.length }}</dd>
      </div>
      <div>
        <dt>First played</dt>
        <dd>{{ day(first) }}</dd>
      </div>
      <div>
        <dt>Last played</dt>
        <dd>{{ day(last) }}</dd>
      </div>
    </dl>
    <ul class="r-playhist__list">
      <li v-for="s in shown" :key="s.id">
        <span>{{ when(s.start_time) }}</span>
        <span class="r-playhist__dur">{{ duration(s.duration_ms) }}</span>
      </li>
    </ul>
    <button
      v-if="sessions.length > SHOWN"
      type="button"
      class="r-playhist__more"
      @click="expanded = !expanded"
    >
      {{ expanded ? "Show fewer" : `Show all ${sessions.length} sessions` }}
    </button>
  </section>
</template>

<style scoped>
.r-playhist {
  margin-top: 16px;
  padding: 14px 16px;
  border: 1px solid var(--r-color-border);
  border-radius: 12px;
  background: var(--r-color-surface);
}
.r-playhist__title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  font-size: 15px;
}
.r-playhist__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin: 0 0 10px;
}
html[data-bp~="xs"] .r-playhist__stats {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.r-playhist__stats dt {
  color: var(--r-color-fg-secondary);
  font-size: 11px;
}
.r-playhist__stats dd {
  margin: 2px 0 0;
  font-size: 14px;
  font-weight: 700;
}
.r-playhist__list {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
}
.r-playhist__list li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 5px 0;
  border-top: 1px solid var(--r-color-border);
}
.r-playhist__dur {
  color: var(--r-color-fg-secondary);
  white-space: nowrap;
}
.r-playhist__more {
  margin-top: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--r-color-brand-primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
</style>
