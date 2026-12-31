<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import GameCover from "@/components/shared/GameCover.vue";
import { RButton, RDialog, RIcon, RTextField } from "@/lib";
import { ROUTES } from "@/plugins/router";
import { hasVerifiedRetroAchievements } from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import type { SimpleRom } from "@/stores/roms";
import {
  BACKLOG_LIMIT,
  BACKLOG_PAGE_SIZE,
  backlogStatus,
  backlogWeek,
  formatHours,
  loadWishlist,
  moveBacklog,
  storyHours,
  type BacklogEntry,
} from "./backlog";

const props = defineProps<{
  account: number;
  roms: SimpleRom[];
  loading: boolean;
  failed: boolean;
}>();
const emit = defineEmits<{ refresh: [] }>();
const open = defineModel<boolean>({ required: true });
const entries = defineModel<BacklogEntry[]>("entries", { required: true });
const { t, locale } = useI18n();
const router = useRouter();
const auth = storeAuth();
const search = ref<string | number | null>("");
const query = ref("");
const ra = ref(false);
const candidates = ref<SimpleRom[]>([]);
const offset = ref(0);
const total = ref(0);
const loadingCandidates = ref(false);
const failedCandidates = ref(false);
const week = backlogWeek();
const ids = computed(() => new Set(entries.value.map((entry) => entry.id)));
const weekly = computed(() =>
  props.roms.filter((rom) =>
    entries.value.some((entry) => entry.id === rom.id && entry.week === week),
  ),
);
const knownHours = computed(() =>
  weekly.value.reduce((sum, rom) => sum + (storyHours(rom) ?? 0), 0),
);
const unknownHours = computed(
  () => weekly.value.filter((rom) => storyHours(rom) === null).length,
);
const unavailable = computed(() => entries.value.length - props.roms.length);
const atLimit = computed(() => entries.value.length >= BACKLOG_LIMIT);
let controller: AbortController | null = null;

function sameAccount() {
  return (
    auth.user?.id === props.account &&
    auth.scopes.includes("roms.read") &&
    auth.scopes.includes("roms.user.read")
  );
}

async function loadPage(nextOffset: number) {
  controller?.abort();
  const request = new AbortController();
  controller = request;
  candidates.value = [];
  failedCandidates.value = false;
  loadingCandidates.value = true;
  try {
    const page = await loadWishlist(
      props.account,
      query.value,
      ra.value,
      nextOffset,
      request.signal,
    );
    if (controller !== request || !sameAccount()) return;
    candidates.value = page.items;
    total.value = page.total;
    offset.value = nextOffset;
  } catch {
    if (controller === request && sameAccount()) {
      failedCandidates.value = true;
      total.value = 0;
    }
  } finally {
    if (controller === request) loadingCandidates.value = false;
  }
}

function submitSearch() {
  query.value = String(search.value ?? "").trim();
  void loadPage(0);
}
watch(ra, () => void loadPage(0));
watch(
  () => auth.user?.id,
  () => {
    if (!sameAccount()) {
      candidates.value = [];
      controller?.abort();
      open.value = false;
    }
  },
);
void loadPage(0);
onBeforeUnmount(() => {
  controller?.abort();
  controller = null;
});

function add(rom: SimpleRom) {
  if (
    sameAccount() &&
    !atLimit.value &&
    !ids.value.has(rom.id) &&
    candidates.value.includes(rom)
  )
    entries.value = [...entries.value, { id: rom.id, week: null }];
}
function launch(id: number) {
  if (!sameAccount() || !props.roms.some((rom) => rom.id === id)) return;
  open.value = false;
  void router.push({ name: ROUTES.LAUNCH, params: { rom: id } });
}
function remove(id: number) {
  if (sameAccount())
    entries.value = entries.value.filter((entry) => entry.id !== id);
}
function move(id: number, dir: -1 | 1) {
  if (sameAccount())
    entries.value = moveBacklog(
      entries.value,
      id,
      dir,
      props.roms.map((rom) => rom.id),
    );
}
function thisWeek(id: number) {
  return entries.value.some((entry) => entry.id === id && entry.week === week);
}
function toggleWeek(id: number) {
  if (sameAccount())
    entries.value = entries.value.map((entry) =>
      entry.id === id ? { ...entry, week: thisWeek(id) ? null : week } : entry,
    );
}
function clearUnavailable() {
  if (!sameAccount() || props.loading || props.failed) return;
  const visible = new Set(props.roms.map((rom) => rom.id));
  entries.value = entries.value.filter((entry) => visible.has(entry.id));
}
function hoursText(hours: number) {
  return formatHours(hours, locale.value);
}
function hoursLabel(rom: SimpleRom) {
  const hours = storyHours(rom);
  return hours === null
    ? t("home.backlog-no-estimate")
    : t("home.backlog-hours", { n: hoursText(hours) });
}
</script>

<template>
  <RDialog
    v-model="open"
    width="840px"
    icon="mdi-playlist-edit"
    scroll-content
    full-height-on-mobile
  >
    <template #header>{{ t("home.backlog-title") }}</template>
    <template #content>
      <div class="backlog">
        <p class="backlog__muted">
          {{ t("home.backlog-hint", { n: BACKLOG_LIMIT }) }}
        </p>
        <div class="backlog__heading">
          <h3>{{ t("home.backlog-next") }}</h3>
          <RButton
            icon="mdi-refresh"
            variant="text"
            :aria-label="t('home.backlog-refresh')"
            :loading="loading"
            @click="emit('refresh')"
          />
        </div>
        <div v-if="!loading && !failed" class="backlog__summary">
          <strong>{{
            t("home.backlog-week-count", { n: weekly.length }, weekly.length)
          }}</strong>
          <span>{{
            t("home.backlog-week-total", {
              n: hoursText(knownHours),
              unknown: unknownHours,
            })
          }}</span>
        </div>
        <p v-if="loading" role="status">{{ t("common.loading-ellipsis") }}</p>
        <p v-else-if="failed" role="status">{{ t("home.backlog-error") }}</p>
        <template v-else>
          <p v-if="!roms.length" class="backlog__muted">
            {{ t("home.backlog-empty") }}
          </p>
          <div v-for="(rom, index) in roms" :key="rom.id" class="backlog__row">
            <router-link
              class="backlog__game"
              :to="{ name: ROUTES.ROM, params: { rom: rom.id } }"
              @click="open = false"
            >
              <GameCover
                :rom="rom"
                :title="rom.name || rom.fs_name"
                :identified="rom.is_identified"
                class="backlog__cover"
                responsive
              />
              <div class="backlog__info">
                <strong>{{ rom.name || rom.fs_name }}</strong>
                <span
                  >{{ rom.platform_display_name }} ·
                  {{ t(backlogStatus(rom)) }}</span
                >
                <span
                  ><RIcon
                    v-if="hasVerifiedRetroAchievements(rom)"
                    icon="mdi-trophy-outline"
                    size="14"
                    :aria-label="t('home.cinema-order-achievements')"
                  />
                  {{ hoursLabel(rom) }}</span
                >
              </div>
            </router-link>
            <div class="backlog__actions">
              <RButton
                icon="mdi-play"
                variant="outlined"
                :aria-label="t('rom.play')"
                :tooltip="t('rom.play')"
                @click="launch(rom.id)"
              />
              <RButton
                icon="mdi-chevron-up"
                variant="text"
                :disabled="index === 0"
                :aria-label="
                  t('home.row-move-up', { row: rom.name || rom.fs_name })
                "
                @click="move(rom.id, -1)"
              />
              <RButton
                icon="mdi-chevron-down"
                variant="text"
                :disabled="index === roms.length - 1"
                :aria-label="
                  t('home.row-move-down', { row: rom.name || rom.fs_name })
                "
                @click="move(rom.id, 1)"
              />
              <RButton
                :icon="
                  thisWeek(rom.id) ? 'mdi-calendar-check' : 'mdi-calendar-plus'
                "
                :variant="thisWeek(rom.id) ? 'flat' : 'outlined'"
                :aria-pressed="thisWeek(rom.id)"
                :aria-label="t('home.backlog-this-week')"
                :tooltip="t('home.backlog-this-week')"
                @click="toggleWeek(rom.id)"
              />
              <RButton
                icon="mdi-close"
                variant="text"
                :aria-label="t('common.remove')"
                @click="remove(rom.id)"
              />
            </div>
          </div>
          <RButton
            v-if="unavailable > 0"
            variant="outlined"
            @click="clearUnavailable"
            >{{
              t("home.backlog-remove-unavailable", { n: unavailable })
            }}</RButton
          >
        </template>
        <h3>{{ t("home.widget-roulette-mode-want-to-play") }}</h3>
        <div class="backlog__filters">
          <RTextField
            v-model="search"
            :label="t('common.search')"
            hide-details
            @keydown.enter.prevent="submitSearch"
          />
          <RButton variant="outlined" @click="submitSearch">{{
            t("common.search")
          }}</RButton>
          <RButton
            :variant="ra ? 'flat' : 'outlined'"
            :aria-pressed="ra"
            prepend-icon="mdi-trophy-outline"
            @click="ra = !ra"
            >{{ t("home.cinema-order-achievements") }}</RButton
          >
        </div>
        <p v-if="atLimit" role="status">
          {{ t("home.backlog-limit", { n: BACKLOG_LIMIT }) }}
        </p>
        <p v-if="loadingCandidates" role="status">
          {{ t("common.loading-ellipsis") }}
        </p>
        <div v-else-if="failedCandidates">
          <p role="status">{{ t("home.backlog-error") }}</p>
          <RButton variant="outlined" @click="loadPage(offset)">{{
            t("common.try-again")
          }}</RButton>
        </div>
        <template v-else>
          <p v-if="!candidates.length" class="backlog__muted">
            {{ t("home.widget-roulette-empty") }}
          </p>
          <div v-for="rom in candidates" :key="rom.id" class="backlog__row">
            <router-link
              class="backlog__game"
              :to="{ name: ROUTES.ROM, params: { rom: rom.id } }"
              @click="open = false"
            >
              <GameCover
                :rom="rom"
                :title="rom.name || rom.fs_name"
                :identified="rom.is_identified"
                class="backlog__cover"
                responsive
              />
              <div class="backlog__info">
                <strong>{{ rom.name || rom.fs_name }}</strong>
                <span
                  >{{ rom.platform_display_name }} · {{ hoursLabel(rom) }}</span
                >
              </div>
            </router-link>
            <RButton
              :icon="ids.has(rom.id) ? 'mdi-check' : 'mdi-plus'"
              variant="outlined"
              :disabled="ids.has(rom.id) || atLimit"
              :aria-label="t('common.add')"
              @click="add(rom)"
            />
          </div>
          <div v-if="total > BACKLOG_PAGE_SIZE" class="backlog__filters">
            <RButton
              variant="outlined"
              :disabled="offset === 0"
              @click="loadPage(Math.max(0, offset - BACKLOG_PAGE_SIZE))"
              >{{ t("common.previous") }}</RButton
            >
            <span
              >{{ offset + 1 }}-{{
                Math.min(total, offset + BACKLOG_PAGE_SIZE)
              }}
              / {{ total }}</span
            >
            <RButton
              variant="outlined"
              :disabled="offset + BACKLOG_PAGE_SIZE >= total"
              @click="loadPage(offset + BACKLOG_PAGE_SIZE)"
              >{{ t("common.next") }}</RButton
            >
          </div>
        </template>
      </div>
    </template>
  </RDialog>
</template>

<style scoped>
.backlog {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.backlog h3,
.backlog p {
  margin: 0;
}
.backlog__muted,
.backlog__summary span,
.backlog__info span {
  color: var(--r-color-fg-muted);
  font-size: 13px;
}
.backlog__heading,
.backlog__actions,
.backlog__filters {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.backlog__heading {
  justify-content: space-between;
}
.backlog__summary {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
}
.backlog__row {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 8px;
  border: 1px solid var(--r-color-border);
  background: var(--r-color-bg-elevated);
  border-radius: var(--r-radius-lg);
  min-width: 0;
}
.backlog__game {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  color: var(--r-color-fg);
  text-decoration: none;
  min-width: 0;
}
.backlog__cover {
  width: 44px;
  flex: 0 0 44px;
}
.backlog__info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.backlog__actions {
  justify-content: flex-end;
}
.backlog__filters > :first-child {
  flex: 1;
  min-width: 140px;
}
html[data-bp~="xs"] .backlog__row {
  flex-wrap: wrap;
}
html[data-bp~="xs"] .backlog__row .backlog__actions {
  width: 100%;
}
</style>
