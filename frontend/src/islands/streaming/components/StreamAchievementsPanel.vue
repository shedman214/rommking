<script setup lang="ts">
// StreamAchievementsPanel (rommking): the player's RetroAchievements progress
// for the running game, drawn over the stream so it also shows in fullscreen.
// Progress comes live from RetroAchievements (an unlock from a minute ago is
// there); when that fails it falls back to the last synced progress. The
// parent pauses the game while this is open.
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { RButton, RIcon } from "@/lib";
import api from "@/services/api";
import storeAuth from "@/stores/auth";
import type { DetailedRom } from "@/stores/roms";

interface LiveEarned {
  ra_id: number;
  date: string | null;
  hardcore: boolean;
}

interface LiveProgress {
  available: boolean;
  reason: "no_account" | "no_game" | "unavailable" | null;
  num_achievements: number;
  num_awarded: number;
  num_awarded_hardcore: number;
  completion: string | null;
  highest_award_kind: string | null;
  earned: LiveEarned[];
}

interface Row {
  id: number;
  title: string;
  description: string;
  points: number;
  icon: string;
  earned: boolean;
  date: string | null;
  hardcore: boolean;
  order: number;
}

const props = defineProps<{
  open: boolean;
  rom: DetailedRom | null;
  /** "paused", "running" (emulator can't pause) or "pending". */
  pauseState: "paused" | "running" | "pending" | "none";
}>();

const emit = defineEmits<{ (e: "close"): void }>();

const auth = storeAuth();
const live = ref<LiveProgress | null>(null);
const loading = ref(false);
const tab = ref<"unlocked" | "locked">("unlocked");

async function load() {
  const rom = props.rom;
  if (!rom) return;
  loading.value = true;
  try {
    const { data } = await api.get<LiveProgress>(
      `/roms/${rom.id}/achievements/live`,
    );
    if (props.rom?.id === rom.id) {
      live.value = data;
      // Nothing unlocked yet: open on what there is to get.
      if (!unlocked.value.length) tab.value = "locked";
    }
  } catch {
    live.value = null;
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.open, props.rom?.id],
  ([open]) => {
    if (open) void load();
  },
  { immediate: true },
);

const synced = computed(() => {
  const rom = props.rom;
  if (!rom?.ra_id) return null;
  return (
    auth.user?.ra_progression?.results?.find(
      (r) => r.rom_ra_id === rom.ra_id,
    ) ?? null
  );
});

const usingLive = computed(() => Boolean(live.value?.available));

const earnedById = computed(() => {
  const map = new Map<number, { date: string | null; hardcore: boolean }>();
  if (usingLive.value) {
    for (const e of live.value?.earned ?? []) {
      map.set(e.ra_id, { date: e.date, hardcore: e.hardcore });
    }
  } else {
    for (const e of synced.value?.earned_achievements ?? []) {
      if (e.ra_id != null) {
        map.set(e.ra_id, {
          date: e.date_hardcore ?? e.date ?? null,
          hardcore: Boolean(e.date_hardcore),
        });
      }
    }
  }
  return map;
});

const rows = computed<Row[]>(() =>
  (props.rom?.merged_ra_metadata?.achievements ?? [])
    .filter((a) => a.ra_id != null)
    .map((a, index) => {
      const hit = earnedById.value.get(a.ra_id as number);
      return {
        id: a.ra_id as number,
        title: a.title ?? "",
        description: a.description ?? "",
        points: a.points ?? 0,
        icon: (hit ? a.badge_url : a.badge_url_lock) ?? a.badge_url ?? "",
        earned: Boolean(hit),
        date: hit?.date ?? null,
        hardcore: hit?.hardcore ?? false,
        order: a.display_order ?? index,
      };
    }),
);

const unlocked = computed(() =>
  rows.value
    .filter((r) => r.earned)
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
);
const locked = computed(() =>
  rows.value.filter((r) => !r.earned).sort((a, b) => a.order - b.order),
);

const total = computed(
  () => rows.value.length || live.value?.num_achievements || 0,
);
const earnedCount = computed(() => unlocked.value.length);
const percent = computed(() =>
  total.value ? Math.round((earnedCount.value / total.value) * 100) : 0,
);
const pointsEarned = computed(() =>
  unlocked.value.reduce((sum, r) => sum + r.points, 0),
);
const pointsTotal = computed(() =>
  rows.value.reduce((sum, r) => sum + r.points, 0),
);

const award = computed(() => {
  const kind = (
    live.value?.highest_award_kind ??
    synced.value?.highest_award_kind ??
    ""
  ).toLowerCase();
  if (kind.includes("mastered")) return "Mastered";
  if (kind.includes("completed")) return "Completed";
  if (kind.includes("beaten")) return "Beaten";
  return null;
});

const notice = computed(() => {
  if (loading.value && !live.value) return null;
  const reason = live.value?.reason;
  if (reason === "no_account" && !synced.value) {
    return "Link your RetroAchievements account in your profile to earn and track achievements.";
  }
  if (reason === "no_game" || (!rows.value.length && !loading.value)) {
    return "This game has no RetroAchievements set.";
  }
  if (!usingLive.value && rows.value.length) {
    return "Showing your last synced progress. RetroAchievements didn't answer just now.";
  }
  return null;
});

function when(date: string | null): string {
  if (!date) return "";
  const parsed = new Date(
    date.replace(" ", "T") + (date.endsWith("Z") ? "" : "Z"),
  );
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const shown = computed(() =>
  tab.value === "unlocked" ? unlocked.value : locked.value,
);

// Escape closes the panel (and must not also count towards the stage's
// double-Esc exit), so it is caught on the window before anything else.
function onKey(event: KeyboardEvent) {
  if (event.key !== "Escape") return;
  event.stopPropagation();
  event.preventDefault();
  emit("close");
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      tab.value = "unlocked";
      window.addEventListener("keydown", onKey, true);
    } else {
      window.removeEventListener("keydown", onKey, true);
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
</script>

<template>
  <div v-if="open" class="r-sach">
    <button
      type="button"
      class="r-sach__backdrop"
      aria-label="Close and resume"
      tabindex="-1"
      @click="emit('close')"
    />
    <section
      class="r-sach__panel"
      role="dialog"
      aria-modal="true"
      aria-label="Your achievements"
    >
      <header class="r-sach__head">
        <RIcon icon="mdi-trophy" class="r-sach__trophy" />
        <div class="r-sach__titles">
          <span class="r-sach__title">Achievements</span>
          <span class="r-sach__game">{{ rom?.name }}</span>
        </div>
        <span v-if="pauseState === 'paused'" class="r-sach__pill">
          <RIcon icon="mdi-pause" size="14" /> Game paused
        </span>
        <span
          v-else-if="pauseState === 'running'"
          class="r-sach__pill r-sach__pill--muted"
        >
          Game still running
        </span>
        <RButton
          icon="mdi-close"
          variant="text"
          density="compact"
          aria-label="Close and resume"
          @click="emit('close')"
        />
      </header>

      <div v-if="total" class="r-sach__summary">
        <div class="r-sach__numbers">
          <strong>{{ earnedCount }} / {{ total }}</strong>
          <span>unlocked · {{ pointsEarned }} / {{ pointsTotal }} points</span>
          <span v-if="award" class="r-sach__award">{{ award }}</span>
        </div>
        <div
          class="r-sach__bar"
          role="progressbar"
          :aria-valuenow="percent"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="`${percent}% unlocked`"
        >
          <span :style="{ width: `${percent}%` }" />
        </div>
      </div>

      <p v-if="notice" class="r-sach__notice">{{ notice }}</p>
      <p v-else-if="loading && !rows.length" class="r-sach__notice">Loading…</p>

      <template v-if="rows.length">
        <div class="r-sach__tabs" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'unlocked'"
            :class="{ on: tab === 'unlocked' }"
            @click="tab = 'unlocked'"
          >
            Unlocked ({{ unlocked.length }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="tab === 'locked'"
            :class="{ on: tab === 'locked' }"
            @click="tab = 'locked'"
          >
            Still to get ({{ locked.length }})
          </button>
        </div>

        <ul class="r-sach__list">
          <li
            v-for="row in shown"
            :key="row.id"
            class="r-sach__row"
            :data-earned="row.earned"
          >
            <img
              v-if="row.icon"
              :src="row.icon"
              alt=""
              class="r-sach__badge"
              loading="lazy"
            />
            <span v-else class="r-sach__badge r-sach__badge--blank" />
            <div class="r-sach__text">
              <span class="r-sach__name">{{ row.title }}</span>
              <span class="r-sach__desc">{{ row.description }}</span>
            </div>
            <div class="r-sach__meta">
              <span class="r-sach__points">{{ row.points }} pts</span>
              <span v-if="row.earned && row.date" class="r-sach__date">
                {{ when(row.date)
                }}<template v-if="row.hardcore"> · Hardcore</template>
              </span>
            </div>
          </li>
          <li v-if="!shown.length" class="r-sach__empty">
            {{
              tab === "unlocked"
                ? "Nothing unlocked yet. Your first one is out there!"
                : "You've unlocked every achievement in this game."
            }}
          </li>
        </ul>
      </template>
    </section>
  </div>
</template>

<style scoped>
.r-sach {
  position: absolute;
  inset: 0;
  z-index: 9;
  /* The stage hides an idle mouse pointer over the game; never over the panel. */
  cursor: default;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 56px 16px 16px;
  background: var(--r-color-overlay-scrim-soft);
}
.r-sach__backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: transparent;
  cursor: default;
}
.r-sach__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(760px, 100%);
  max-height: 100%;
  padding: 16px;
  overflow: hidden;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 14px;
  background: var(--r-color-panel);
  color: var(--r-color-fg);
  box-shadow: 0 12px 40px var(--r-color-overlay-scrim-strong);
}
.r-sach__head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.r-sach__trophy {
  color: var(--r-color-overlay-gold);
}
.r-sach__titles {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.r-sach__title {
  font-size: 18px;
  font-weight: 600;
}
.r-sach__game {
  overflow: hidden;
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.r-sach__pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--r-color-success) 20%, transparent);
  color: var(--r-color-success);
  font-size: 12px;
  white-space: nowrap;
}
.r-sach__pill--muted {
  background: color-mix(in srgb, var(--r-color-fg) 10%, transparent);
  color: var(--r-color-fg-secondary);
}
.r-sach__summary {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.r-sach__numbers {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  font-size: 13px;
}
.r-sach__numbers strong {
  font-size: 18px;
}
.r-sach__numbers span {
  color: var(--r-color-fg-secondary);
}
.r-sach__numbers .r-sach__award {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--r-color-overlay-gold);
  color: var(--r-color-canvas-bg);
  font-size: 11px;
  font-weight: 600;
}
.r-sach__bar {
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: color-mix(in srgb, var(--r-color-fg) 12%, transparent);
}
.r-sach__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(
    90deg,
    var(--r-color-overlay-gold),
    var(--r-color-warning)
  );
}
.r-sach__notice {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 13px;
}
.r-sach__tabs {
  display: flex;
  gap: 6px;
}
.r-sach__panel :is(button, a) {
  cursor: pointer;
}
.r-sach__tabs button {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 8px;
  background: transparent;
  color: var(--r-color-fg-secondary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.r-sach__tabs button.on {
  border-color: var(--r-color-brand-primary);
  background: color-mix(in srgb, var(--r-color-brand-primary) 18%, transparent);
  color: var(--r-color-fg);
}
.r-sach__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}
.r-sach__row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--r-color-fg) 5%, transparent);
}
.r-sach__row[data-earned="false"] .r-sach__badge {
  filter: grayscale(1);
  opacity: 0.7;
}
.r-sach__badge {
  flex: none;
  width: 64px;
  height: 64px;
  border-radius: 8px;
  object-fit: cover;
}
.r-sach__badge--blank {
  background: color-mix(in srgb, var(--r-color-fg) 12%, transparent);
}
.r-sach__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.r-sach__name {
  font-size: 15px;
  font-weight: 600;
}
.r-sach__desc {
  color: var(--r-color-fg-secondary);
  font-size: 14px;
  line-height: 1.4;
}
.r-sach__meta {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: 13px;
}
.r-sach__points {
  font-weight: 600;
}
.r-sach__date {
  color: var(--r-color-fg-secondary);
  white-space: nowrap;
}
.r-sach__empty {
  padding: 12px;
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  text-align: center;
}
html[data-bp~="xs"] .r-sach {
  padding: 48px 8px 8px;
}
html[data-bp~="xs"] .r-sach__badge {
  width: 44px;
  height: 44px;
}
html[data-bp~="xs"] .r-sach__name {
  font-size: 14px;
}
html[data-bp~="xs"] .r-sach__desc {
  font-size: 13px;
}
</style>
