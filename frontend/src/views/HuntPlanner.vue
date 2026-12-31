<script setup lang="ts">
// Achievement Hunt Planner (rommking): pick the next RetroAchievements hunt.
// Lists your started sets (closest to mastery, beaten but not mastered, gone
// cold) and library sets you have not started, pins up to six hunts as goals
// (kept in your synced UI settings) and suggests one with "Pick for me".
import { storeToRefs } from "pinia";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { HuntGame, HuntPlanner } from "@/__generated__";
import { usePageTitle } from "@/composables/usePageTitle";
import { useUISettings } from "@/composables/useUISettings";
import {
  RAlert,
  RButton,
  REmptyState,
  RIcon,
  RProgressLinear,
  RSegmentedControl,
  RSelect,
  RSpinner,
} from "@/lib";
import type { SegmentedControlItem } from "@/lib/primitives/RSegmentedControl/types";
import { ROUTES } from "@/plugins/router";
import huntApi from "@/services/api/huntPlanner";
import storeAuth from "@/stores/auth";
import { errorMessage } from "@/utils/errorMessage";
import {
  almostThere,
  awardCounts,
  beatenNotMastered,
  forMode,
  GOALS_MAX,
  goalReached,
  goneCold,
  type HuntGoal,
  type HuntList,
  type HuntMode,
  type HuntTarget,
  isBeaten,
  parseGoals,
  percent,
  pickNext,
  pointsLeft,
  serializeGoals,
} from "@/utils/huntPlanner";

const PAGE = 40;

const { t } = useI18n();
usePageTitle(() => t("hunt.title"));
const { user } = storeToRefs(storeAuth());
const { huntGoals, huntMode } = useUISettings();

const data = ref<HuntPlanner | null>(null);
const loading = ref(true);
const error = ref("");
const list = ref<HuntList>("almost");
const platform = ref<string | null>(null);
const shown = ref(PAGE);
const pick = ref<HuntGame | null>(null);

async function load() {
  loading.value = true;
  error.value = "";
  try {
    data.value = await huntApi.get();
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    loading.value = false;
  }
}
onMounted(load);

const mode = computed<HuntMode>({
  get: () => (huntMode.value === "hardcore" ? "hardcore" : "casual"),
  set: (next) => {
    huntMode.value = next;
  },
});
const modeItems = computed<SegmentedControlItem<HuntMode>[]>(() => [
  { id: "casual", label: t("hunt.mode-casual"), icon: "mdi-controller" },
  { id: "hardcore", label: t("hunt.mode-hardcore"), icon: "mdi-fire" },
]);
// Hardcore counts only hardcore unlocks, see forMode.
const started = computed(() =>
  forMode(data.value?.started ?? [], mode.value),
);
const awards = computed(() => awardCounts(started.value));
const notStarted = computed(() => data.value?.not_started ?? []);
const byId = computed(() => {
  const map = new Map<number, HuntGame>();
  for (const g of [...started.value, ...notStarted.value]) map.set(g.rom_id, g);
  return map;
});

const goals = computed<HuntGoal[]>({
  get: () => parseGoals(huntGoals.value),
  set: (next) => {
    huntGoals.value = serializeGoals(next);
  },
});
const goalCards = computed(() =>
  goals.value.map((goal) => ({ goal, game: byId.value.get(goal.rom_id) })),
);
const pinned = (romId: number) => goals.value.some((g) => g.rom_id === romId);
const goalsFull = computed(() => goals.value.length >= GOALS_MAX);

function togglePin(game: HuntGame) {
  if (pinned(game.rom_id)) {
    goals.value = goals.value.filter((g) => g.rom_id !== game.rom_id);
    return;
  }
  if (goalsFull.value) return;
  const target: HuntTarget = isBeaten(game) ? "master" : "beat";
  goals.value = [...goals.value, { rom_id: game.rom_id, target }];
}
function setTarget(romId: number, target: HuntTarget) {
  goals.value = goals.value.map((g) =>
    g.rom_id === romId ? { ...g, target } : g,
  );
}
function removeGoal(romId: number) {
  goals.value = goals.value.filter((g) => g.rom_id !== romId);
}

function pickForMe() {
  pick.value = pickNext(
    started.value,
    notStarted.value,
    goals.value,
    Math.random,
    pick.value?.rom_id,
  );
}

const listItems = computed<SegmentedControlItem<HuntList>[]>(() => [
  {
    id: "almost",
    label: t("hunt.list-almost"),
    icon: "mdi-flag-checkered",
    badge: almostThere(started.value).length,
  },
  {
    id: "beaten",
    label: t("hunt.list-beaten"),
    icon: "mdi-sword",
    badge: beatenNotMastered(started.value).length,
  },
  {
    id: "cold",
    label: t("hunt.list-cold"),
    icon: "mdi-snowflake",
    badge: goneCold(started.value).length,
  },
  {
    id: "new",
    label: t("hunt.list-new"),
    icon: "mdi-star-plus-outline",
    badge: data.value?.not_started_total ?? 0,
  },
]);

const currentList = computed(() => {
  switch (list.value) {
    case "beaten":
      return beatenNotMastered(started.value);
    case "cold":
      return goneCold(started.value);
    case "new":
      return notStarted.value;
    default:
      return almostThere(started.value);
  }
});
const platformItems = computed(() => {
  const names = new Set(currentList.value.map((g) => g.platform));
  return [
    { title: t("hunt.all-platforms"), value: null },
    ...[...names].sort().map((name) => ({ title: name, value: name })),
  ];
});
const filtered = computed(() =>
  platform.value
    ? currentList.value.filter((g) => g.platform === platform.value)
    : currentList.value,
);
const visible = computed(() => filtered.value.slice(0, shown.value));
function selectList(next: HuntList | null) {
  if (!next) return;
  list.value = next;
  platform.value = null;
  shown.value = PAGE;
}

const stats = computed(() => [
  {
    icon: "mdi-progress-clock",
    label: t("hunt.stat-in-progress"),
    value: almostThere(started.value).length,
  },
  {
    icon: "mdi-sword",
    label: t("hunt.stat-beaten"),
    value: awards.value.beaten,
  },
  {
    icon: "mdi-crown-outline",
    label: t("hunt.stat-mastered"),
    value: awards.value.mastered,
  },
  {
    icon: "mdi-star-plus-outline",
    label: t("hunt.stat-to-start"),
    value: data.value?.not_started_total ?? 0,
  },
]);

function progressText(game: HuntGame): string {
  const left = pointsLeft(game);
  const base = t("hunt.progress", {
    earned: game.earned,
    total: game.achievements,
  });
  return left == null
    ? base
    : `${base} · ${t("hunt.points-left", { n: left }, left)}`;
}
function emptyHint(): string {
  if (list.value === "new") return t("hunt.empty-new");
  if (!data.value?.ra_username) return t("hunt.empty-unlinked");
  return t("hunt.empty-started");
}
</script>

<template>
  <div class="r-hunt">
    <header class="r-hunt__head">
      <div>
        <h1><span aria-hidden="true">🏆 </span>{{ t("hunt.title") }}</h1>
        <p class="r-hunt__sub">{{ t("hunt.subtitle") }}</p>
      </div>
      <RButton
        color="primary"
        prepend-icon="mdi-dice-5-outline"
        :disabled="loading || !data"
        data-test="hunt-pick"
        @click="pickForMe"
      >
        {{ t(pick ? "hunt.pick-again" : "hunt.pick") }}
      </RButton>
    </header>

    <RAlert
      v-if="data && !data.ra_username"
      type="info"
      class="r-hunt__alert"
      :title="t('hunt.unlinked-title')"
    >
      {{ t("hunt.unlinked-text") }}
      <router-link
        v-if="user"
        :to="{ name: ROUTES.USER_PROFILE, params: { user: user.id } }"
      >
        {{ t("hunt.unlinked-link") }}
      </router-link>
    </RAlert>
    <p
      v-else-if="data && !data.synced"
      class="r-hunt__muted"
      data-test="hunt-not-synced"
    >
      {{ t("hunt.not-synced") }}
    </p>

    <div v-if="loading" class="r-hunt__loading"><RSpinner /></div>
    <p v-else-if="error" class="r-hunt__error">
      {{ error }}
      <RButton variant="text" @click="load">{{ t("hunt.retry") }}</RButton>
    </p>

    <template v-else-if="data">
      <div class="r-hunt__mode">
        <RSegmentedControl
          :model-value="mode"
          :items="modeItems"
          variant="tab"
          :aria-label="t('hunt.mode-label')"
          data-test="hunt-mode"
          @update:model-value="(v) => v && (mode = v as HuntMode)"
        />
        <span class="r-hunt__muted">{{ t(`hunt.mode-hint-${mode}`) }}</span>
      </div>
      <ul class="r-hunt__stats">
        <li v-for="s in stats" :key="s.label" class="r-hunt__stat">
          <RIcon :icon="s.icon" size="18" />
          <span class="r-hunt__stat-value">{{ s.value }}</span>
          <span class="r-hunt__stat-label">{{ s.label }}</span>
        </li>
      </ul>

      <section
        v-if="pick"
        class="r-hunt__pick"
        :aria-label="t('hunt.pick-title')"
        data-test="hunt-pick-card"
      >
        <img
          v-if="pick.cover"
          :src="pick.cover"
          alt=""
          class="r-hunt__pick-cover"
        />
        <div class="r-hunt__pick-body">
          <span class="r-hunt__eyebrow">{{ t("hunt.pick-title") }}</span>
          <router-link
            :to="{ name: ROUTES.ROM, params: { rom: pick.rom_id } }"
            class="r-hunt__pick-name"
          >
            {{ pick.name }}
          </router-link>
          <span class="r-hunt__muted">{{ pick.platform }}</span>
          <RProgressLinear
            v-if="pick.earned"
            :model-value="percent(pick)"
            :height="6"
            rounded
            :aria-label="progressText(pick)"
          />
          <span class="r-hunt__muted">
            {{
              pick.earned
                ? progressText(pick)
                : t(
                    "hunt.achievements",
                    { n: pick.achievements },
                    pick.achievements,
                  )
            }}
          </span>
          <div class="r-hunt__actions">
            <RButton
              size="small"
              variant="outlined"
              :to="{ name: ROUTES.ROM, params: { rom: pick.rom_id } }"
              prepend-icon="mdi-open-in-app"
            >
              {{ t("hunt.open-game") }}
            </RButton>
            <RButton
              size="small"
              variant="outlined"
              :disabled="goalsFull && !pinned(pick.rom_id)"
              :prepend-icon="
                pinned(pick.rom_id) ? 'mdi-pin-off-outline' : 'mdi-pin-outline'
              "
              @click="togglePin(pick)"
            >
              {{ t(pinned(pick.rom_id) ? "hunt.unpin" : "hunt.pin") }}
            </RButton>
          </div>
        </div>
      </section>

      <section class="r-hunt__section" :aria-label="t('hunt.goals-title')">
        <h2>
          {{ t("hunt.goals-title") }}
          <span class="r-hunt__count">{{ goals.length }}/{{ GOALS_MAX }}</span>
        </h2>
        <p v-if="!goals.length" class="r-hunt__muted">
          {{ t("hunt.goals-empty") }}
        </p>
        <ul v-else class="r-hunt__goals">
          <li
            v-for="{ goal, game } in goalCards"
            :key="goal.rom_id"
            class="r-hunt__goal"
            :class="{ 'r-hunt__goal--done': game && goalReached(goal, game) }"
          >
            <template v-if="game">
              <img
                v-if="game.cover"
                :src="game.cover"
                alt=""
                class="r-hunt__cover"
              />
              <span v-else class="r-hunt__cover r-hunt__cover--empty">
                <RIcon icon="mdi-trophy-outline" size="20" />
              </span>
              <div class="r-hunt__goal-body">
                <router-link
                  :to="{ name: ROUTES.ROM, params: { rom: game.rom_id } }"
                  class="r-hunt__name"
                >
                  {{ game.name }}
                </router-link>
                <RProgressLinear
                  :model-value="percent(game)"
                  :height="6"
                  rounded
                  :color="goalReached(goal, game) ? 'success' : 'primary'"
                  :aria-label="progressText(game)"
                />
                <span class="r-hunt__muted">
                  {{
                    goalReached(goal, game)
                      ? t("hunt.goal-done")
                      : progressText(game)
                  }}
                </span>
                <div class="r-hunt__actions">
                  <RSegmentedControl
                    :model-value="goal.target"
                    :items="[
                      { id: 'beat', label: t('hunt.target-beat') },
                      { id: 'master', label: t('hunt.target-master') },
                    ]"
                    variant="tab"
                    size="x-small"
                    :aria-label="t('hunt.target')"
                    @update:model-value="
                      (v) => v && setTarget(goal.rom_id, v as HuntTarget)
                    "
                  />
                  <RButton
                    size="small"
                    variant="text"
                    icon="mdi-close"
                    :aria-label="t('hunt.unpin')"
                    @click="removeGoal(goal.rom_id)"
                  />
                </div>
              </div>
            </template>
            <template v-else>
              <div class="r-hunt__goal-body">
                <span class="r-hunt__muted">{{ t("hunt.goal-missing") }}</span>
                <RButton
                  size="small"
                  variant="text"
                  @click="removeGoal(goal.rom_id)"
                >
                  {{ t("hunt.unpin") }}
                </RButton>
              </div>
            </template>
          </li>
        </ul>
      </section>

      <section class="r-hunt__section" :aria-label="t('hunt.lists-title')">
        <div class="r-hunt__list-head">
          <!-- Four labelled tabs do not fit a phone: the row scrolls instead. -->
          <div class="r-hunt__tabs">
            <RSegmentedControl
              :model-value="list"
              :items="listItems"
              variant="tab"
              :aria-label="t('hunt.lists-title')"
              @update:model-value="selectList"
            />
          </div>
          <RSelect
            v-model="platform"
            class="r-hunt__platform"
            :items="platformItems"
            :label="t('hunt.platform')"
            variant="outlined"
            density="comfortable"
            hide-details
          />
        </div>
        <p class="r-hunt__muted r-hunt__list-hint">
          {{ t(`hunt.hint-${list}`) }}
        </p>

        <REmptyState
          v-if="!filtered.length"
          icon="mdi-trophy-outline"
          :title="t('hunt.empty-title')"
          :hint="emptyHint()"
        />
        <ul v-else class="r-hunt__rows">
          <li v-for="game in visible" :key="game.rom_id" class="r-hunt__row">
            <img
              v-if="game.cover"
              :src="game.cover"
              alt=""
              loading="lazy"
              class="r-hunt__cover"
            />
            <span v-else class="r-hunt__cover r-hunt__cover--empty">
              <RIcon icon="mdi-trophy-outline" size="20" />
            </span>
            <div class="r-hunt__row-body">
              <router-link
                :to="{ name: ROUTES.ROM, params: { rom: game.rom_id } }"
                class="r-hunt__name"
              >
                {{ game.name }}
              </router-link>
              <span class="r-hunt__muted">
                {{ game.platform }}
                <template v-if="game.want_to_play">
                  · {{ t("hunt.want-to-play") }}
                </template>
              </span>
              <template v-if="game.earned">
                <RProgressLinear
                  :model-value="percent(game)"
                  :height="4"
                  rounded
                  :aria-label="progressText(game)"
                />
                <span class="r-hunt__muted">{{ progressText(game) }}</span>
              </template>
              <span v-else class="r-hunt__muted">
                {{
                  t(
                    "hunt.achievements",
                    { n: game.achievements },
                    game.achievements,
                  )
                }}
              </span>
            </div>
            <RButton
              size="small"
              variant="text"
              :icon="pinned(game.rom_id) ? 'mdi-pin' : 'mdi-pin-outline'"
              :color="pinned(game.rom_id) ? 'primary' : undefined"
              :disabled="goalsFull && !pinned(game.rom_id)"
              :aria-label="t(pinned(game.rom_id) ? 'hunt.unpin' : 'hunt.pin')"
              :aria-pressed="pinned(game.rom_id)"
              data-test="hunt-pin"
              @click="togglePin(game)"
            />
          </li>
        </ul>
        <div v-if="filtered.length > shown" class="r-hunt__more">
          <RButton variant="outlined" @click="shown += PAGE">
            {{ t("hunt.show-more", { n: filtered.length - shown }) }}
          </RButton>
        </div>
        <p
          v-if="list === 'new' && data.not_started_total > notStarted.length"
          class="r-hunt__muted"
        >
          {{
            t("hunt.new-capped", {
              shown: notStarted.length,
              total: data.not_started_total,
            })
          }}
        </p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.r-hunt {
  max-width: 1100px;
  margin: 0 auto;
  padding: 24px 20px 48px;
}
.r-hunt__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 24px;
  margin-bottom: 16px;
}
.r-hunt__head h1 {
  margin: 0;
  font-size: 1.8rem;
}
.r-hunt__sub {
  margin: 4px 0 0;
  color: var(--r-color-fg-muted);
}
.r-hunt__alert {
  margin-bottom: 16px;
}
.r-hunt__muted {
  color: var(--r-color-fg-muted);
  font-size: 0.85rem;
}
.r-hunt__error {
  color: var(--r-color-danger);
}
.r-hunt__loading {
  display: grid;
  place-items: center;
  padding: 48px 0;
}
.r-hunt__mode {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin: 0 0 14px;
}
.r-hunt__mode .r-hunt__muted {
  margin: 0;
}
.r-hunt__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
  margin: 0 0 20px;
  padding: 0;
  list-style: none;
}
.r-hunt__stat {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 2px 10px;
  padding: 12px 14px;
  border: 1px solid var(--r-color-border);
  border-radius: 10px;
  background: var(--r-color-bg-elevated);
}
.r-hunt__stat > :first-child {
  grid-row: span 2;
  color: var(--r-color-primary);
}
.r-hunt__stat-value {
  font-size: 1.3rem;
  font-weight: var(--r-font-weight-bold);
}
.r-hunt__stat-label {
  color: var(--r-color-fg-muted);
  font-size: 0.8rem;
}
.r-hunt__pick {
  display: flex;
  gap: 16px;
  margin-bottom: 20px;
  padding: 16px;
  border: 1px solid var(--r-color-primary);
  border-radius: 12px;
  background: var(--r-color-bg-elevated);
}
.r-hunt__pick-cover {
  width: 96px;
  height: 128px;
  flex: none;
  border-radius: 8px;
  object-fit: cover;
}
.r-hunt__pick-body {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
}
.r-hunt__eyebrow {
  color: var(--r-color-primary);
  font-size: 0.75rem;
  font-weight: var(--r-font-weight-bold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.r-hunt__pick-name {
  font-size: 1.2rem;
  font-weight: var(--r-font-weight-bold);
  color: inherit;
  text-decoration: none;
}
.r-hunt__section {
  margin-bottom: 24px;
}
.r-hunt__section h2 {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 10px;
  font-size: 1.15rem;
}
.r-hunt__count {
  color: var(--r-color-fg-muted);
  font-size: 0.85rem;
  font-weight: normal;
}
.r-hunt__goals {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-hunt__goal,
.r-hunt__row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--r-color-border);
  border-radius: 10px;
  background: var(--r-color-bg-elevated);
}
.r-hunt__goal {
  align-items: flex-start;
}
.r-hunt__goal--done {
  border-color: var(--r-color-success);
}
.r-hunt__goal-body,
.r-hunt__row-body {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
}
.r-hunt__cover {
  width: 48px;
  height: 64px;
  flex: none;
  border-radius: 6px;
  object-fit: cover;
}
.r-hunt__cover--empty {
  display: grid;
  place-items: center;
  background: var(--r-color-surface);
  color: var(--r-color-fg-muted);
}
.r-hunt__name {
  overflow: hidden;
  color: inherit;
  font-weight: var(--r-font-weight-bold);
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.r-hunt__name:hover,
.r-hunt__name:focus-visible,
.r-hunt__pick-name:hover,
.r-hunt__pick-name:focus-visible {
  text-decoration: underline;
}
.r-hunt__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
}
.r-hunt__pick .r-hunt__actions {
  justify-content: flex-start;
}
.r-hunt__list-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.r-hunt__tabs {
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}
.r-hunt__platform {
  width: 220px;
  max-width: 100%;
}
.r-hunt__list-hint {
  margin: 8px 0 12px;
}
.r-hunt__rows {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-hunt__more {
  display: flex;
  justify-content: center;
  margin-top: 16px;
}
/* Phones. */
html[data-bp~="xs"] .r-hunt {
  padding: 16px 12px 96px;
}
html[data-bp~="xs"] .r-hunt__head h1 {
  font-size: 1.5rem;
}
html[data-bp~="xs"] .r-hunt__stats {
  grid-template-columns: repeat(2, 1fr);
}
html[data-bp~="xs"] .r-hunt__rows,
html[data-bp~="xs"] .r-hunt__goals {
  grid-template-columns: 1fr;
}
html[data-bp~="xs"] .r-hunt__platform {
  width: 100%;
}
html[data-bp~="xs"] .r-hunt__pick-cover {
  width: 72px;
  height: 96px;
}
</style>
