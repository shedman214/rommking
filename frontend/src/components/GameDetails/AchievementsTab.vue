<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import DocsLink from "@/components/shared/DocsLink.vue";
import { REmptyState, RSegmentedControl } from "@/lib";
import api from "@/services/api";
import { toBrowserLocale } from "@/utils";
import type { AchievementRow } from "@/utils/achievements";

export interface AchievementSource {
  id: "retroachievements" | "steam";
  name: string;
  rows: AchievementRow[];
}

defineOptions({ inheritAttrs: false });

const { t, locale } = useI18n();

const props = defineProps<{
  sources: AchievementSource[];
  /** rommking: the game, for "Players on this server" (RetroAchievements). */
  romId?: number;
}>();

// ---- rommking: other players on this server ----
interface RAPlayer {
  user_id: number;
  username: string;
  is_me: boolean;
  num_awarded: number;
  num_awarded_hardcore: number;
  max_possible: number | null;
  highest_award_kind: string | null;
  most_recent_awarded_date: string | null;
  earned_ra_ids: number[];
}
const players = ref<RAPlayer[]>([]);
watch(
  () => props.romId,
  async (id) => {
    players.value = [];
    if (!id) return;
    try {
      const { data } = await api.get<RAPlayer[]>(
        `/roms/${id}/achievements/players`,
      );
      if (props.romId === id) players.value = data;
    } catch {
      // No list is fine: the tab still shows your own progress.
    }
  },
  { immediate: true },
);
const showPlayers = computed(
  () =>
    source.value?.id === "retroachievements" &&
    players.value.some((p) => !p.is_me),
);
// Who holds each achievement, keyed like the rows ("ra:<id>").
const holders = computed(() => {
  const map = new Map<string, RAPlayer[]>();
  for (const p of players.value) {
    for (const id of p.earned_ra_ids) {
      const key = `ra:${id}`;
      map.set(key, [...(map.get(key) ?? []), p]);
    }
  }
  return map;
});
function playerPercent(p: RAPlayer): number {
  const max = p.max_possible || achievements.value.length || 0;
  return max ? Math.min(100, Math.round((p.num_awarded / max) * 100)) : 0;
}
function awardLabel(kind: string | null): string {
  if (!kind) return "";
  if (kind.includes("mastered")) return "Mastered";
  if (kind.includes("completed")) return "Completed";
  if (kind.includes("beaten")) return "Beaten";
  return "";
}
function avatarUrl(p: RAPlayer): string {
  return `/api/users/${p.user_id}/avatar`;
}
function initial(p: RAPlayer): string {
  return (p.username[0] ?? "?").toUpperCase();
}

type TypeFilter = "all" | "progression" | "missable" | "win_condition";
type StatusFilter = "all" | "earned" | "locked";

const sourceId = ref<AchievementSource["id"] | null>(
  props.sources[0]?.id ?? null,
);
const typeFilter = ref<TypeFilter>("all");
const statusFilter = ref<StatusFilter>("all");

// A ROM switch can drop the chosen provider, so fall back to the first set.
watch(
  () => props.sources.map((s) => s.id),
  (ids) => {
    if (!sourceId.value || !ids.includes(sourceId.value)) {
      sourceId.value = ids[0] ?? null;
      typeFilter.value = "all";
    }
  },
);

const source = computed(
  () => props.sources.find((s) => s.id === sourceId.value) ?? props.sources[0],
);
const sourceItems = computed(() =>
  props.sources.map((s) => ({ id: s.id, label: s.name })),
);

const achievements = computed<AchievementRow[]>(() => source.value?.rows ?? []);

const hasPoints = computed(() =>
  achievements.value.some((a) => a.points !== null),
);
const hasTypes = computed(() => achievements.value.some((a) => a.type));

const totalPoints = computed(() =>
  achievements.value.reduce((sum, a) => sum + (a.points ?? 0), 0),
);
const progressionCount = computed(
  () => achievements.value.filter((a) => a.type === "progression").length,
);
const missableCount = computed(
  () => achievements.value.filter((a) => a.type === "missable").length,
);
const earnedCount = computed(
  () => achievements.value.filter((a) => a.earned).length,
);
const hardcoreCount = computed(
  () => achievements.value.filter((a) => a.hardcore).length,
);
const completion = computed(() =>
  achievements.value.length
    ? Math.floor((earnedCount.value / achievements.value.length) * 100)
    : 0,
);

const filtered = computed<AchievementRow[]>(() => {
  let list = achievements.value;
  // The type buttons are hidden for a set without types, so no filter applies.
  if (hasTypes.value && typeFilter.value !== "all") {
    list = list.filter((a) => a.type === typeFilter.value);
  }
  if (statusFilter.value === "earned") {
    list = list.filter((a) => a.earned);
  } else if (statusFilter.value === "locked") {
    list = list.filter((a) => !a.earned);
  }
  return list;
});

function selectSource(id: AchievementSource["id"]) {
  sourceId.value = id;
  typeFilter.value = "all";
}

function toggleStatus(target: StatusFilter) {
  statusFilter.value = statusFilter.value === target ? "all" : target;
}

function unlockedOn(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString(
    toBrowserLocale(locale.value),
    { day: "numeric", month: "short", year: "numeric" },
  );
}

function globalPercent(percent: number): string {
  // Rare unlocks read as 0.3%, common ones as 42%.
  const digits = percent < 10 ? 1 : 0;
  return t("rom.achievements-global-percent", {
    percent: percent.toLocaleString(toBrowserLocale(locale.value), {
      maximumFractionDigits: digits,
    }),
  });
}

function typeFilterLabel(f: TypeFilter): string {
  switch (f) {
    case "all":
      return t("rom.achievements-filter-all");
    case "progression":
      return t("rom.achievements-filter-progression");
    case "missable":
      return t("rom.achievements-filter-missable");
    case "win_condition":
      return t("rom.achievements-filter-win-condition");
  }
}

function achievementTypeLabel(type: string | null | undefined): string {
  switch (type) {
    case "progression":
      return t("rom.achievements-type-progression");
    case "missable":
      return t("rom.achievements-type-missable");
    case "win_condition":
      return t("rom.achievements-type-win-condition");
    default:
      return type ?? "";
  }
}
</script>

<template>
  <section class="r-det-ach">
    <RSegmentedControl
      v-if="sources.length > 1"
      :model-value="source?.id ?? null"
      :items="sourceItems"
      variant="tab"
      :aria-label="t('rom.achievements')"
      class="r-det-ach__sources"
      @update:model-value="selectSource"
    />

    <REmptyState
      v-if="!achievements.length"
      icon="mdi-trophy-outline"
      :title="t('rom.achievements-no-data')"
    >
      <template #corner>
        <DocsLink docs="achievements" :topic="t('rom.tab-achievements')" />
      </template>
    </REmptyState>

    <template v-else>
      <header class="r-det-ach__summary">
        <div class="r-det-ach__stat">
          <div class="r-det-ach__stat-val">
            {{ earnedCount }} / {{ achievements.length }}
          </div>
          <div class="r-det-ach__stat-lbl">{{ t("rom.achievements") }}</div>
        </div>
        <div v-if="hardcoreCount" class="r-det-ach__stat">
          <div class="r-det-ach__stat-val r-det-ach__stat-val--hardcore">
            {{ hardcoreCount }}
          </div>
          <div class="r-det-ach__stat-lbl">
            {{ t("rom.achievements-hardcore") }}
          </div>
        </div>
        <div v-if="hasPoints" class="r-det-ach__stat">
          <div class="r-det-ach__stat-val">
            {{ totalPoints }}
          </div>
          <div class="r-det-ach__stat-lbl">
            {{ t("rom.achievements-total-points") }}
          </div>
        </div>
        <div v-else class="r-det-ach__stat">
          <div class="r-det-ach__stat-val">{{ completion }}%</div>
          <div class="r-det-ach__stat-lbl">
            {{ t("rom.achievements-completion") }}
          </div>
        </div>
        <div v-if="progressionCount" class="r-det-ach__stat">
          <div class="r-det-ach__stat-val">
            {{ progressionCount }}
          </div>
          <div class="r-det-ach__stat-lbl">
            {{ t("rom.achievements-progression") }}
          </div>
        </div>
        <div v-if="missableCount" class="r-det-ach__stat">
          <div class="r-det-ach__stat-val r-det-ach__stat-val--missable">
            {{ missableCount }}
          </div>
          <div class="r-det-ach__stat-lbl">
            {{ t("rom.achievements-missable") }}
          </div>
        </div>
      </header>

      <!-- rommking: everyone on this server who plays this game. -->
      <section v-if="showPlayers" class="r-det-ach__players">
        <h3 class="r-det-ach__players-title">Players on this server</h3>
        <ul class="r-det-ach__players-list">
          <li
            v-for="p in players"
            :key="p.user_id"
            class="r-det-ach__player"
            :class="{ 'r-det-ach__player--me': p.is_me }"
          >
            <span class="r-det-ach__avatar" :title="p.username">
              <img
                :src="avatarUrl(p)"
                alt=""
                loading="lazy"
                @error="($event.target as HTMLImageElement).remove()"
              />
              <span aria-hidden="true">{{ initial(p) }}</span>
            </span>
            <span class="r-det-ach__player-main">
              <span class="r-det-ach__player-name">
                {{ p.username }}{{ p.is_me ? " (you)" : "" }}
                <span
                  v-if="awardLabel(p.highest_award_kind)"
                  class="r-det-ach__award"
                  >{{ awardLabel(p.highest_award_kind) }}</span
                >
              </span>
              <span
                class="r-det-ach__bar"
                role="progressbar"
                :aria-valuenow="playerPercent(p)"
                aria-valuemin="0"
                aria-valuemax="100"
                :aria-label="`${p.username}: ${playerPercent(p)}%`"
              >
                <span :style="{ width: `${playerPercent(p)}%` }" />
              </span>
              <span class="r-det-ach__player-meta">
                {{ p.num_awarded }} /
                {{ p.max_possible ?? achievements.length }} ·
                {{ playerPercent(p) }}%
                <template v-if="p.num_awarded_hardcore">
                  · {{ p.num_awarded_hardcore }} hardcore</template
                >
                <template v-if="p.most_recent_awarded_date">
                  · last
                  {{
                    unlockedOn(Date.parse(p.most_recent_awarded_date) / 1000)
                  }}</template
                >
              </span>
            </span>
          </li>
        </ul>
      </section>

      <div class="r-det-ach__filters">
        <template v-if="hasTypes">
          <button
            v-for="f in [
              'all',
              'progression',
              'missable',
              'win_condition',
            ] as TypeFilter[]"
            :key="f"
            type="button"
            class="r-det-ach__filter"
            :class="{ 'r-det-ach__filter--active': typeFilter === f }"
            @click="typeFilter = f"
          >
            {{ typeFilterLabel(f) }}
          </button>
          <span class="r-det-ach__filter-sep" />
        </template>
        <button
          type="button"
          class="r-det-ach__filter r-det-ach__filter--earned"
          :class="{ 'r-det-ach__filter--active': statusFilter === 'earned' }"
          @click="toggleStatus('earned')"
        >
          ✓ {{ t("rom.achievements-earned") }}
        </button>
        <button
          type="button"
          class="r-det-ach__filter r-det-ach__filter--locked"
          :class="{ 'r-det-ach__filter--active': statusFilter === 'locked' }"
          @click="toggleStatus('locked')"
        >
          ⊘ {{ t("rom.achievements-locked") }}
        </button>
        <DocsLink
          class="r-det-ach__docs"
          docs="achievements"
          :topic="t('rom.tab-achievements')"
        />
      </div>

      <div class="r-det-ach__grid">
        <article
          v-for="a in filtered"
          :key="a.key"
          class="r-det-ach__row"
          :class="{
            'r-det-ach__row--locked': !a.earned,
            'r-det-ach__row--hardcore': a.hardcore,
          }"
        >
          <div class="r-det-ach__badge">
            <img
              v-if="a.icon"
              :src="a.icon"
              :alt="a.hidden ? '' : a.title"
              loading="lazy"
              @error="
                ($event.target as HTMLImageElement).style.visibility = 'hidden'
              "
            />
          </div>
          <div class="r-det-ach__text">
            <div class="r-det-ach__title">
              {{ a.hidden ? t("rom.achievements-hidden") : a.title }}
            </div>
            <div class="r-det-ach__desc">
              {{
                a.hidden
                  ? t("rom.achievements-hidden-description")
                  : a.description
              }}
            </div>
            <div
              v-if="showPlayers && holders.get(a.key)?.length"
              class="r-det-ach__holders"
              :aria-label="`Unlocked by ${holders
                .get(a.key)!
                .map((p) => p.username)
                .join(', ')}`"
            >
              <span
                v-for="p in holders.get(a.key)!.slice(0, 6)"
                :key="p.user_id"
                class="r-det-ach__avatar r-det-ach__avatar--sm"
                :title="p.username"
              >
                <img
                  :src="avatarUrl(p)"
                  alt=""
                  loading="lazy"
                  @error="($event.target as HTMLImageElement).remove()"
                />
                <span aria-hidden="true">{{ initial(p) }}</span>
              </span>
              <span
                v-if="holders.get(a.key)!.length > 6"
                class="r-det-ach__holders-more"
                >+{{ holders.get(a.key)!.length - 6 }}</span
              >
            </div>
            <div v-if="a.unlockedAt !== null" class="r-det-ach__meta">
              {{
                t("rom.achievements-unlocked-on", {
                  date: unlockedOn(a.unlockedAt),
                })
              }}
            </div>
          </div>
          <div class="r-det-ach__right">
            <div v-if="a.points !== null" class="r-det-ach__points">
              {{ t("rom.achievements-points-n", { n: a.points }) }}
            </div>
            <div v-if="a.globalPercent !== null" class="r-det-ach__points">
              {{ globalPercent(a.globalPercent) }}
            </div>
            <span
              v-if="a.type"
              class="r-det-ach__type"
              :class="`r-det-ach__type--${a.type}`"
            >
              {{ achievementTypeLabel(a.type) }}
            </span>
          </div>
        </article>
      </div>
    </template>
  </section>
</template>

<style scoped>
.r-det-ach {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.r-det-ach__sources {
  align-self: flex-start;
}

/* ── Summary ─────────────────────────────────────────── */
.r-det-ach__players {
  margin: 12px 0;
  padding: 12px 14px;
  background: var(--r-color-bg-elevated);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
}
.r-det-ach__players-title {
  margin: 0 0 10px;
  font-size: 14px;
}
.r-det-ach__players-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-det-ach__player {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.r-det-ach__player-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.r-det-ach__player-name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.r-det-ach__player--me .r-det-ach__player-name {
  color: var(--r-color-brand-primary);
}
.r-det-ach__award {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--r-color-warning) 25%, transparent);
  color: var(--r-color-fg);
  font-size: 11px;
}
.r-det-ach__bar {
  display: block;
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--r-color-surface);
}
.r-det-ach__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--r-color-brand-primary);
}
.r-det-ach__player-meta {
  color: var(--r-color-fg-secondary);
  font-size: 11px;
}
.r-det-ach__avatar {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  overflow: hidden;
  border-radius: 50%;
  background: var(--r-color-surface);
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  font-weight: 700;
}
.r-det-ach__avatar img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.r-det-ach__avatar--sm {
  width: 20px;
  height: 20px;
  margin-right: -4px;
  border: 1px solid var(--r-color-bg-elevated);
  font-size: 10px;
}
.r-det-ach__holders {
  display: flex;
  align-items: center;
  margin: 4px 0 2px;
}
.r-det-ach__holders-more {
  margin-left: 8px;
  color: var(--r-color-fg-secondary);
  font-size: 11px;
}
.r-det-ach__summary {
  display: flex;
  flex-wrap: wrap;
  gap: 14px 0;
  background: var(--r-color-bg-elevated);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  padding: 14px 0;
}
.r-det-ach__stat {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  border-right: 1px solid var(--r-color-border);
  padding: 0 12px;
}
.r-det-ach__stat:last-child {
  border-right: none;
}
.r-det-ach__stat-val {
  font-size: 20px;
  font-weight: var(--r-font-weight-bold);
  color: var(--r-color-fg);
  font-variant-numeric: tabular-nums;
}
.r-det-ach__stat-val--hardcore {
  color: var(--r-color-romm-gold);
}
.r-det-ach__stat-val--missable {
  color: var(--r-color-warning);
}
.r-det-ach__stat-lbl {
  font-size: 10px;
  font-weight: var(--r-font-weight-bold);
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--r-color-fg-faint);
}

/* ── Filters ─────────────────────────────────────────── */
.r-det-ach__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.r-det-ach__docs {
  margin-inline-start: auto;
}
.r-det-ach__filter {
  appearance: none;
  background: var(--r-color-surface);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-pill);
  color: var(--r-color-fg-secondary);
  padding: 5px 13px;
  font-size: 11.5px;
  font-weight: var(--r-font-weight-medium);
  cursor: pointer;
  font-family: inherit;
  text-transform: capitalize;
  transition:
    background var(--r-motion-fast),
    color var(--r-motion-fast),
    border-color var(--r-motion-fast);
}
.r-det-ach__filter:hover {
  color: var(--r-color-fg);
  background: var(--r-color-surface-hover);
}
.r-det-ach__filter--active {
  color: var(--r-color-bg);
  background: var(--r-color-fg);
  border-color: var(--r-color-fg);
}
.r-det-ach__filter--earned.r-det-ach__filter--active {
  color: var(--r-color-fg);
  background: color-mix(
    in srgb,
    var(--r-color-status-base-success) 30%,
    transparent
  );
  border-color: color-mix(
    in srgb,
    var(--r-color-status-base-success) 50%,
    transparent
  );
}
.r-det-ach__filter--locked.r-det-ach__filter--active {
  color: var(--r-color-fg);
  background: color-mix(
    in srgb,
    var(--r-color-status-base-danger) 24%,
    transparent
  );
  border-color: color-mix(
    in srgb,
    var(--r-color-status-base-danger) 45%,
    transparent
  );
}
.r-det-ach__filter-sep {
  width: 1px;
  height: 16px;
  background: var(--r-color-surface-hover);
  margin: 0 4px;
}

/* ── List ────────────────────────────────────────────── */
.r-det-ach__grid {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.r-det-ach__row {
  display: grid;
  grid-template-columns: 52px 1fr auto;
  gap: 14px;
  align-items: center;
  padding: 10px 14px;
  background: var(--r-color-bg-elevated);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
}
/* Only the badge fades: faded text would fall below 4.5:1 contrast. */
.r-det-ach__row--locked .r-det-ach__badge {
  opacity: var(--r-opacity-inactive);
}
/* Steam has no locked icon for some achievements, so the unlocked one stands in. */
.r-det-ach__row--locked .r-det-ach__badge img {
  filter: grayscale(1);
}
.r-det-ach__row--locked .r-det-ach__title {
  color: var(--r-color-fg-muted);
}

.r-det-ach__badge {
  width: 52px;
  height: 52px;
  border-radius: 8px;
  overflow: hidden;
  background: var(--r-color-bg-elevated);
  flex-shrink: 0;
}
.r-det-ach__badge img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.r-det-ach__row--hardcore .r-det-ach__badge {
  box-shadow: 0 0 0 2px var(--r-color-romm-gold);
}

.r-det-ach__title {
  font-size: 13px;
  font-weight: var(--r-font-weight-semibold);
  color: var(--r-color-fg);
}
.r-det-ach__desc {
  font-size: 11.5px;
  color: var(--r-color-fg-muted);
  margin-top: 2px;
  line-height: 1.4;
}
.r-det-ach__meta {
  font-size: 10.5px;
  color: var(--r-color-fg-muted);
  margin-top: 3px;
}

.r-det-ach__right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  white-space: nowrap;
}
.r-det-ach__points {
  font-size: 12px;
  font-weight: var(--r-font-weight-bold);
  color: var(--r-color-fg-secondary);
  font-variant-numeric: tabular-nums;
}
.r-det-ach__type {
  font-size: 9.5px;
  font-weight: var(--r-font-weight-bold);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 2px 7px;
  border-radius: 8px;
  background: var(--r-color-surface);
  color: var(--r-color-fg-secondary);
}
.r-det-ach__type--progression {
  background: color-mix(in srgb, var(--r-color-provider-igdb) 18%, transparent);
  color: color-mix(in srgb, var(--r-color-provider-igdb) 95%, transparent);
}
.r-det-ach__type--missable {
  background: color-mix(in srgb, var(--r-color-warning) 18%, transparent);
  color: color-mix(in srgb, var(--r-color-warning-fg) 95%, transparent);
}
.r-det-ach__type--win_condition {
  background: color-mix(
    in srgb,
    var(--r-color-status-base-success) 18%,
    transparent
  );
  color: color-mix(in srgb, var(--r-color-success) 95%, transparent);
}
</style>
