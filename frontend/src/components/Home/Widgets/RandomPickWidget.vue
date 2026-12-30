<script setup lang="ts">
// Both random and weekly picks use the protected server-side sampler.
// rommking: the plain pick doubles as the Smart Game Roulette. A tune menu
// picks the pool (Want to play, unfinished, co-op...) plus time, genre and
// platform; the server says which pool a game came from and the card shows
// that reason. "Anything" keeps the ordinary uniform pick.
import { computed, nextTick, onMounted, ref, watch } from "vue";
import type { ComponentPublicInstance } from "vue";
import { useI18n } from "vue-i18n";
import CachedPlatformIcon from "@/components/shared/CachedPlatformIcon.vue";
import GameCover from "@/components/shared/GameCover.vue";
import { useSnackbar } from "@/composables/useSnackbar";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { useVisiblePoll } from "@/composables/useVisiblePoll";
import {
  RButton,
  RChip,
  RDivider,
  RIcon,
  RMenu,
  RMenuItem,
  RSelect,
} from "@/lib";
import { ROUTES } from "@/plugins/router";
import romApi from "@/services/api/rom";
import type { RouletteMode, RoulettePool } from "@/services/api/rom";
import storePlatforms from "@/stores/platforms";
import type { SimpleRom } from "@/stores/roms";
import { focusFromInput } from "@/utils/autofocus";
import { releaseYear } from "@/utils/time";
import WidgetCard from "./WidgetCard.vue";

defineOptions({ inheritAttrs: false });

const props = defineProps<{ weekly?: boolean }>();
const { t } = useI18n();
const snackbar = useSnackbar();

// The reroll button shows a real die face rather than the stacked
// `dice-multiple` glyph, which reads as two windows at this size. Each
// roll lands on a different face.
const DICE_FACES = [
  "mdi-dice-1-outline",
  "mdi-dice-2-outline",
  "mdi-dice-3-outline",
  "mdi-dice-4-outline",
  "mdi-dice-5-outline",
  "mdi-dice-6-outline",
];

type PickMode = "random" | RouletteMode;

const MODES: readonly { id: PickMode; icon: string }[] = [
  { id: "random", icon: "mdi-dice-multiple-outline" },
  { id: "smart", icon: "mdi-auto-fix" },
  { id: "want_to_play", icon: "mdi-bookmark-outline" },
  { id: "unfinished", icon: "mdi-progress-clock" },
  { id: "never_played", icon: "mdi-new-box" },
  { id: "achievements", icon: "mdi-trophy-outline" },
  { id: "coop", icon: "mdi-account-multiple-outline" },
  { id: "for_you", icon: "mdi-star-shooting-outline" },
];

const TIME_OPTIONS = [2, 5, 10, 20] as const;

const REASON_ICONS: Record<RoulettePool, string> = {
  want_to_play: "mdi-bookmark-outline",
  unfinished: "mdi-progress-clock",
  never_played: "mdi-new-box",
  achievements: "mdi-trophy-outline",
  coop: "mdi-account-multiple-outline",
  for_you: "mdi-star-shooting-outline",
  genre: "mdi-heart-outline",
  random: "mdi-clover-outline",
};

// Per user and device, like the other Home widget choices.
const mode = useUserLocalStorage<PickMode>("home.roulette.mode", "random");
const maxHours = useUserLocalStorage<number | null>(
  "home.roulette.maxHours",
  null,
  {
    serializer: {
      read: (v) => (v === "" || v === "null" ? null : Number(v) || null),
      write: (v) => (v === null ? "null" : String(v)),
    },
  },
);
const genre = useUserLocalStorage<string>("home.roulette.genre", "");
const platformId = useUserLocalStorage<number>("home.roulette.platformId", 0);

const platformsStore = storePlatforms();
const menuOpen = ref(false);
const genreOptions = ref<string[]>([]);
let genresLoaded = false;

const pick = ref<SimpleRom | null>(null);
const pool = ref<RoulettePool | null>(null);
const reasonGenre = ref<string | null>(null);
const seedName = ref<string | null>(null);
const loading = ref(false);
const failed = ref(false);
const diceFace = ref(DICE_FACES[Math.floor(Math.random() * DICE_FACES.length)]);
const rerollBtn = ref<ComponentPublicInstance | null>(null);
let lastWeek: string | null = null;

function utcWeek(): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function rerollEl(): HTMLElement | null {
  return (rerollBtn.value?.$el as HTMLElement | undefined) ?? null;
}

const title = computed(() => pick.value?.name || pick.value?.fs_name || "");

const pickReleaseYear = computed(() =>
  releaseYear(pick.value?.metadatum?.first_release_date),
);

const region = computed(() => pick.value?.regions?.[0] ?? null);

const isRoulette = computed(() => !props.weekly && mode.value !== "random");

const hasFilters = computed(
  () => maxHours.value !== null || !!genre.value || !!platformId.value,
);

const placeholder = computed(() => {
  if (failed.value) return t("home.widget-random-pick-error");
  if (props.weekly) return t("home.widget-game-of-week-empty");
  if (isRoulette.value || hasFilters.value)
    return t("home.widget-roulette-empty");
  return t("home.widget-random-pick-empty");
});

const reason = computed(() => {
  if (!isRoulette.value || !pool.value) return null;
  if (pool.value === "for_you" && seedName.value) {
    return t("home.widget-roulette-reason-for-you-seed", {
      name: seedName.value,
    });
  }
  if (pool.value === "genre" && reasonGenre.value) {
    return t("home.widget-roulette-reason-genre", { genre: reasonGenre.value });
  }
  return t(`home.widget-roulette-reason-${pool.value.replaceAll("_", "-")}`);
});

const reasonIcon = computed(() =>
  pool.value ? REASON_ICONS[pool.value] : "mdi-clover-outline",
);

const platformOptions = computed(() => [
  { title: t("home.widget-roulette-any"), value: 0 },
  ...platformsStore.filledPlatforms.map((p) => ({
    title: p.display_name,
    value: p.id,
  })),
]);

const genreItems = computed(() => [
  { title: t("home.widget-roulette-any"), value: "" },
  ...genreOptions.value.map((g) => ({ title: g, value: g })),
]);

function modeLabel(id: PickMode): string {
  return t(`home.widget-roulette-mode-${id.replaceAll("_", "-")}`);
}

async function loadGenres() {
  if (genresLoaded) return;
  genresLoaded = true;
  try {
    const { data } = await romApi.getRomFilters();
    genreOptions.value = [...(data.genres ?? [])].sort((a, b) =>
      a.localeCompare(b),
    );
  } catch {
    genresLoaded = false;
  }
}

watch(menuOpen, (open) => {
  if (open) void loadGenres();
});

function rollDiceFace() {
  const others = DICE_FACES.filter((face) => face !== diceFace.value);
  diceFace.value = others[Math.floor(Math.random() * others.length)];
}

async function reroll({ notify }: { notify: boolean }) {
  if (loading.value) return;
  if (!props.weekly) rollDiceFace();
  const requestedWeek = utcWeek();
  // Disabling the button pulls focus to <body>; hand it back after.
  const hadFocus = document.activeElement === rerollEl();
  loading.value = true;
  try {
    // `null` means the library holds no roms.
    if (props.weekly) {
      const { data } = await romApi.getRandomRom({ weekly: true });
      lastWeek = requestedWeek;
      pick.value = data;
    } else if (!isRoulette.value && !hasFilters.value) {
      const { data } = await romApi.getRandomRom();
      pick.value = data;
      pool.value = null;
    } else {
      const { data } = await romApi.getRoulettePick({
        mode: mode.value === "random" ? "smart" : mode.value,
        platformIds: platformId.value ? [platformId.value] : null,
        genres: genre.value ? [genre.value] : null,
        maxHours: maxHours.value,
        excludeRomId: pick.value?.id ?? null,
      });
      pick.value = data.rom;
      pool.value = data.pool;
      reasonGenre.value = data.genre ?? null;
      seedName.value = data.seed_rom_name ?? null;
    }
    failed.value = false;
  } catch {
    // A failed weekly refresh must not display the previous week’s pick.
    if (props.weekly) pick.value = null;
    failed.value = true;
    if (notify) snackbar.error(t("home.widget-random-pick-error"));
  } finally {
    loading.value = false;
    if (hadFocus) {
      await nextTick();
      focusFromInput(rerollEl());
    }
  }
}

function onReroll() {
  void reroll({ notify: true });
}

function chooseMode(id: PickMode) {
  mode.value = id;
  menuOpen.value = false;
  void reroll({ notify: true });
}

function chooseTime(hours: number | null) {
  maxHours.value = hours;
  if (mode.value === "random") mode.value = "smart";
  void reroll({ notify: true });
}

function onGenre(value: string | null) {
  genre.value = value ?? "";
  if (genre.value && mode.value === "random") mode.value = "smart";
  void reroll({ notify: true });
}

function onPlatform(value: number | null) {
  platformId.value = value ?? 0;
  void reroll({ notify: true });
}

// The first pick is ours, not the user's: the card carries its own
// failure copy, so it stays out of the snackbar stack.
onMounted(() => reroll({ notify: false }));

useVisiblePoll(
  () => {
    if (props.weekly && lastWeek !== utcWeek()) {
      void reroll({ notify: false });
    }
  },
  60_000,
  { immediate: props.weekly === true },
);
</script>

<template>
  <WidgetCard
    :title="t(weekly ? 'home.widget-game-of-week' : 'home.widget-random-pick')"
    :loading="loading"
  >
    <template v-if="!weekly" #action>
      <RMenu
        v-model="menuOpen"
        location="bottom end"
        :offset="6"
        width="280px"
        max-height="min(70vh, 560px)"
        :close-on-content-click="false"
        sheet-on-mobile
      >
        <template #activator="{ props: menuProps }">
          <RButton
            v-bind="menuProps"
            variant="text"
            size="small"
            icon="mdi-tune-variant"
            class="r-widget-pick__tune"
            :class="{ 'r-widget-pick__tune--on': isRoulette || hasFilters }"
            :tooltip="t('home.widget-roulette-options')"
            :aria-label="t('home.widget-roulette-options')"
          />
        </template>
        <div class="r-roulette-menu">
          <div class="r-roulette-menu__label">
            {{ t("home.widget-roulette-pick-from") }}
          </div>
          <RMenuItem
            v-for="m in MODES"
            :key="m.id"
            :icon="mode === m.id ? 'mdi-check' : m.icon"
            :label="modeLabel(m.id)"
            :aria-pressed="mode === m.id"
            :class="{ 'r-roulette-menu__item--on': mode === m.id }"
            @click="chooseMode(m.id)"
          />
          <RDivider />
          <div class="r-roulette-menu__label">
            {{ t("home.widget-roulette-time") }}
          </div>
          <div class="r-roulette-menu__chips" role="group">
            <RButton
              size="x-small"
              :variant="maxHours === null ? 'flat' : 'outlined'"
              :aria-pressed="maxHours === null"
              @click="chooseTime(null)"
            >
              {{ t("home.widget-roulette-time-any") }}
            </RButton>
            <RButton
              v-for="h in TIME_OPTIONS"
              :key="h"
              size="x-small"
              :variant="maxHours === h ? 'flat' : 'outlined'"
              :aria-pressed="maxHours === h"
              @click="chooseTime(h)"
            >
              {{ t("home.widget-roulette-time-hours", { n: h }) }}
            </RButton>
          </div>
          <p v-if="maxHours !== null" class="r-roulette-menu__note">
            {{ t("home.widget-roulette-time-note") }}
          </p>
          <RDivider />
          <div class="r-roulette-menu__fields">
            <RSelect
              :model-value="genre"
              :items="genreItems"
              item-title="title"
              item-value="value"
              :label="t('home.widget-roulette-genre')"
              density="compact"
              hide-details
              searchable
              @update:model-value="onGenre"
            />
            <RSelect
              :model-value="platformId"
              :items="platformOptions"
              item-title="title"
              item-value="value"
              :label="t('home.widget-roulette-platform')"
              density="compact"
              hide-details
              searchable
              @update:model-value="onPlatform"
            />
          </div>
        </div>
      </RMenu>
      <RButton
        ref="rerollBtn"
        variant="text"
        size="small"
        :icon="diceFace"
        :disabled="loading"
        class="r-widget-pick__reroll"
        :tooltip="t('home.widget-random-pick-reroll')"
        :aria-label="t('home.widget-random-pick-reroll')"
        @click="onReroll"
      />
    </template>
    <router-link
      v-if="pick"
      class="r-widget-pick__body"
      :to="{ name: ROUTES.ROM, params: { rom: pick.id } }"
    >
      <GameCover
        :rom="pick"
        :title="title"
        :identified="pick.is_identified"
        class="r-widget-pick__cover"
        responsive
      />
      <div class="r-widget-pick__info">
        <div class="r-widget-pick__name">{{ title }}</div>
        <div class="r-widget-pick__platform">
          <CachedPlatformIcon
            :slug="pick.platform_slug"
            :name="pick.platform_display_name"
            :size="14"
          />
          <span class="r-widget-pick__platform-name">
            {{ pick.platform_display_name }}
          </span>
        </div>
        <!-- Year + region disambiguate the pick when a library holds
             several variations of the same title. -->
        <div v-if="reason" class="r-widget-pick__reason">
          <RIcon :icon="reasonIcon" size="13" aria-hidden="true" />
          <span>{{ reason }}</span>
        </div>
        <div v-if="pickReleaseYear || region" class="r-widget-pick__meta">
          <span v-if="pickReleaseYear">{{ pickReleaseYear }}</span>
          <RChip v-if="region" size="x-small" variant="translucent">
            {{ region }}
          </RChip>
        </div>
      </div>
    </router-link>
    <div v-else class="r-widget-pick__empty">
      {{ placeholder }}
    </div>
  </WidgetCard>
</template>

<style scoped>
.r-widget-pick__body {
  display: flex;
  gap: 10px;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: inherit;
  text-decoration: none;
  border-radius: var(--r-radius-sm);
}

/* Fixed height, natural width: the cover renders at its image's true
   aspect (GameCover measures it), matching the gallery. The descendant
   selector outweighs GameCover's base `width: 100%` so width can follow
   the ratio. */
.r-widget-pick__body .r-widget-pick__cover {
  height: 70px;
  width: auto;
  flex-shrink: 0;
  --r-cover-radius: var(--r-radius-sm);
}

.r-widget-pick__info {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.r-widget-pick__name {
  font-size: 12.5px;
  font-weight: var(--r-font-weight-semibold);
  line-height: 1.2;
  color: var(--r-color-fg);
  /* Clamp at 2 lines: random covers + 70px height keep the card from
     growing when the picked title is long. */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  transition: color var(--r-motion-fast) var(--r-motion-ease-out);
}

/* Hover is gated to pointer modalities so a parked cursor doesn't
   compete with the focused element under keyboard / gamepad. */
html:not([data-input="pad"]) .r-widget-pick__body:hover .r-widget-pick__name,
.r-widget-pick__body:focus-visible .r-widget-pick__name {
  color: var(--r-color-brand-primary);
}

.r-widget-pick__platform {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 11px;
  color: var(--r-color-fg-muted);
}

.r-widget-pick__platform-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.r-widget-pick__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: auto;
  font-size: 11px;
  color: var(--r-color-fg-muted);
  font-variant-numeric: tabular-nums;
}

/* The die reads as a die only above the button's default glyph size. */
.r-widget-pick__reroll :deep(.r-button__icon) {
  font-size: 19px;
}

.r-widget-pick__reason {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-size: 11px;
  color: var(--r-color-brand-primary);
}

.r-widget-pick__reason span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.r-widget-pick__tune--on {
  color: var(--r-color-brand-primary);
}

.r-roulette-menu {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 0;
}

.r-roulette-menu__label {
  padding: 6px 14px 2px;
  font-size: 11px;
  font-weight: var(--r-font-weight-semibold);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--r-color-fg-muted);
}

.r-roulette-menu__item--on {
  color: var(--r-color-brand-primary);
}

.r-roulette-menu__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 14px;
}

.r-roulette-menu__note {
  margin: 0;
  padding: 2px 14px 4px;
  font-size: 11px;
  color: var(--r-color-fg-faint);
}

.r-roulette-menu__fields {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 8px 14px 6px;
}

.r-widget-pick__empty {
  font-size: 12px;
  color: var(--r-color-fg-faint);
  margin-top: auto;
}
</style>
