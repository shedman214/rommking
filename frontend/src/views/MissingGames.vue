<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useCan } from "@/composables/useCan";
import { useConfirm } from "@/composables/useConfirm";
import { usePageTitle } from "@/composables/usePageTitle";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, REmptyState, RIcon, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import api from "@/services/api";
import gameRequestsApi from "@/services/api/gameRequests";
import storePlatforms from "@/stores/platforms";
import storeScanning from "@/stores/scanning";
import { toError } from "@/utils/toError";

interface MissingRom {
  id: number;
  name: string | null;
  fs_name: string;
  platform_id: number;
  platform_slug: string;
  platform_display_name: string;
  path_cover_small: string | null;
}

const PAGE = 60;
const { t } = useI18n();
usePageTitle(() => t("missingGames.title"));
const snackbar = useSnackbar();
const confirm = useConfirm();
const platforms = storePlatforms();
const scan = storeScanning();
const canManage = useCan("rom.delete");

const items = ref<MissingRom[]>([]);
const total = ref<number | null>(null);
const loading = ref(false);
const platformId = ref<number | 0>(0);
const query = ref("");
const canRequest = ref(false);
const requesting = ref<Set<number>>(new Set());
const bulkBusy = ref(false);

// Requested games, remembered on this device so the button stays "Requested".
const STORE = "rommking_requested_games";
function loadRequested(): Set<number> {
  try {
    return new Set(JSON.parse(localStorage.getItem(STORE) || "[]") as number[]);
  } catch {
    return new Set();
  }
}
const requested = ref<Set<number>>(loadRequested());
function markRequested(id: number) {
  const next = new Set(requested.value).add(id);
  requested.value = next;
  try {
    localStorage.setItem(STORE, JSON.stringify([...next].slice(-2000)));
  } catch {
    // best effort
  }
}

const platformOptions = computed(() =>
  [...platforms.allPlatforms]
    .filter((p) => p.rom_count > 0)
    .sort((a, b) => (a.display_name || a.name).localeCompare(b.display_name || b.name)),
);

let pending: AbortController | undefined;

async function load(reset = true) {
  if (scan.scanning) return;
  pending?.abort();
  const request = new AbortController();
  pending = request;
  loading.value = true;
  try {
    const { data } = await api.get<{ items: MissingRom[]; total: number }>("/roms", {
      signal: request.signal,
      params: {
        missing: true,
        limit: PAGE,
        offset: reset ? 0 : items.value.length,
        order_by: "name",
        order_dir: "asc",
        with_char_index: false,
        ...(platformId.value ? { platform_ids: [platformId.value] } : {}),
        ...(query.value.trim() ? { search_term: query.value.trim() } : {}),
      },
    });
    if (request.signal.aborted) return;
    items.value = reset ? data.items : [...items.value, ...data.items];
    total.value = data.total;
  } catch (e) {
    if (!request.signal.aborted) snackbar.error(toError(e).message);
  } finally {
    if (pending === request) loading.value = false;
  }
}

let searchTimer: ReturnType<typeof setTimeout> | null = null;
watch(() => scan.scanning, (scanning) => {
  if (scanning) {
    pending?.abort();
  } else {
    void load();
  }
});
watch(platformId, () => void load(true));
watch(query, () => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void load(true), 350);
});

onScopeDispose(() => {
  pending?.abort();
  if (searchTimer) clearTimeout(searchTimer);
});

onMounted(() => {
  void load(true);
  void gameRequestsApi.enabled().then((v) => (canRequest.value = v));
});

const title = (r: MissingRom) => r.name || r.fs_name;

async function request(r: MissingRom, quiet = false) {
  requesting.value = new Set(requesting.value).add(r.id);
  try {
    await gameRequestsApi.requestGame(title(r), r.platform_display_name, r.platform_slug);
    markRequested(r.id);
    if (!quiet) snackbar.success(t("missingGames.requested-one", { title: title(r) }));
    return true;
  } catch (e) {
    if (!quiet) snackbar.error(t("missingGames.request-failed", { error: toError(e).message }));
    return false;
  } finally {
    const next = new Set(requesting.value);
    next.delete(r.id);
    requesting.value = next;
  }
}

const unrequested = computed(() => items.value.filter((r) => !requested.value.has(r.id)));

async function requestAllShown() {
  const list = unrequested.value;
  if (!list.length) return;
  const ok = await confirm({
    title: t("missingGames.request-all-title"),
    body: t("missingGames.request-all-body", { n: list.length }, list.length),
    confirmText: t("missingGames.request-all-confirm", { n: list.length }, list.length),
  });
  if (!ok) return;
  bulkBusy.value = true;
  let done = 0;
  for (const r of list) {
    if (await request(r, true)) done += 1;
  }
  bulkBusy.value = false;
  snackbar.success(t("missingGames.requested-many", { n: done, total: list.length }));
}
</script>

<template>
  <div class="r-mg">
    <header class="r-mg__head">
      <div>
        <h1>{{ t("missingGames.title") }}</h1>
        <p class="r-mg__sub">{{ t("missingGames.subtitle") }}</p>
      </div>
      <div class="r-mg__links">
        <RouterLink :to="{ name: ROUTES.MISSING_FROM_LIBRARY }" class="r-mg__link">
          <RIcon icon="mdi-format-list-checks" size="16" /> {{ t("missingGames.checklists") }}
        </RouterLink>
        <RouterLink
          v-if="canManage"
          :to="{ name: ROUTES.LIBRARY_MANAGEMENT, query: { tab: 'missing' } }"
          class="r-mg__link"
        >
          <RIcon icon="mdi-table-cog" size="16" /> {{ t("missingGames.manage") }}
        </RouterLink>
      </div>
    </header>

    <div class="r-mg__toolbar">
      <select v-model.number="platformId" :disabled="scan.scanning" class="r-mg__select" :aria-label="t('missingGames.platform')">
        <option :value="0">{{ t("missingGames.all-platforms") }}</option>
        <option v-for="p in platformOptions" :key="p.id" :value="p.id">
          {{ p.display_name || p.name }}
        </option>
      </select>
      <input
        v-model="query"
        :disabled="scan.scanning"
        type="search"
        class="r-mg__search"
        :placeholder="t('missingGames.search')"
        :aria-label="t('missingGames.search')"
      />
      <span v-if="total !== null" class="r-mg__count">{{ t("missingGames.count", { n: total }, total) }}</span>
      <span v-if="scan.scanning" role="status">{{ t("scan.scan-in-progress") }}</span>
      <RButton
        v-if="!scan.scanning && canRequest && unrequested.length"
        variant="outlined"
        prepend-icon="mdi-gift-outline"
        :loading="bulkBusy"
        @click="requestAllShown"
      >
        {{ t("missingGames.request-all", { n: unrequested.length }, unrequested.length) }}
      </RButton>
    </div>

    <div v-if="loading && !items.length" class="r-mg__loading"><RSpinner /></div>
    <REmptyState
      v-else-if="!items.length && !scan.scanning && total === 0"
      icon="mdi-check-all"
      :title="t('missingGames.none')"
      :hint="t('missingGames.none-hint')"
    />

    <ul v-else-if="items.length" class="r-mg__list">
      <li v-for="r in items" :key="r.id" class="r-mg__row">
        <RouterLink :to="{ name: ROUTES.ROM, params: { rom: r.id } }" class="r-mg__game">
          <img v-if="r.path_cover_small" :src="r.path_cover_small" alt="" loading="lazy" class="r-mg__cover" />
          <span v-else class="r-mg__cover r-mg__cover--none"><RIcon icon="mdi-file-question-outline" size="20" /></span>
          <span class="r-mg__text">
            <span class="r-mg__name">{{ title(r) }}</span>
            <span class="r-mg__meta">{{ r.platform_display_name }}</span>
            <span class="r-mg__file">{{ r.fs_name }}</span>
          </span>
        </RouterLink>
        <RButton
          v-if="canRequest"
          class="r-mg__req"
          size="small"
          :variant="requested.has(r.id) ? 'text' : 'outlined'"
          :disabled="scan.scanning || requested.has(r.id) || bulkBusy"
          :loading="requesting.has(r.id)"
          :prepend-icon="requested.has(r.id) ? 'mdi-check' : 'mdi-gift-outline'"
          @click="request(r)"
        >
          {{ requested.has(r.id) ? t("missingGames.requested") : t("missingGames.request") }}
        </RButton>
      </li>
    </ul>

    <div v-if="!scan.scanning && total !== null && items.length < total" class="r-mg__more">
      <RButton variant="outlined" :loading="loading" @click="load(false)">
        {{ t("missingGames.load-more", { n: total - items.length }) }}
      </RButton>
    </div>
  </div>
</template>

<style scoped>
.r-mg {
  padding: 24px var(--r-row-pad, 24px) 40px;
  max-width: 1100px;
  margin: 0 auto;
}
.r-mg__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 16px;
}
.r-mg__head h1 {
  margin: 0;
  font-size: 26px;
}
.r-mg__sub {
  margin: 4px 0 0;
  color: var(--r-color-fg-secondary);
}
.r-mg__links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}
.r-mg__link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  color: var(--r-color-fg);
  text-decoration: none;
  font-size: 14px;
}
.r-mg__link:hover {
  text-decoration: underline;
}
.r-mg__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}
.r-mg__select,
.r-mg__search {
  min-height: 42px;
  padding: 8px 12px;
  border-radius: 10px;
  border: 1px solid var(--r-color-border, rgb(255 255 255 / 0.2));
  background: var(--r-color-surface, rgb(255 255 255 / 0.04));
  color: inherit;
  font: inherit;
}
.r-mg__select {
  min-width: 200px;
}
.r-mg__search {
  flex: 1 1 220px;
  min-width: 0;
}
.r-mg__count {
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  white-space: nowrap;
}
.r-mg__loading {
  display: grid;
  place-items: center;
  padding: 50px 0;
}
.r-mg__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.r-mg__row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--r-color-bg-elevated, rgb(255 255 255 / 0.04));
}
.r-mg__game {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}
.r-mg__cover {
  width: 44px;
  height: 58px;
  object-fit: cover;
  border-radius: 6px;
  flex: none;
}
.r-mg__cover--none {
  display: grid;
  place-items: center;
  background: var(--r-color-surface, rgb(255 255 255 / 0.08));
}
.r-mg__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.r-mg__name {
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.r-mg__meta,
.r-mg__file {
  font-size: 12px;
  color: var(--r-color-fg-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.r-mg__req {
  flex: none;
}
.r-mg__more {
  display: flex;
  justify-content: center;
  margin-top: 16px;
}

html[data-bp~="sm-and-down"] .r-mg {
  padding: 16px 16px 96px;
}
html[data-bp~="sm-and-down"] .r-mg__head {
  flex-direction: column;
}
html[data-bp~="sm-and-down"] .r-mg__select {
  flex: 1 1 100%;
}
html[data-bp~="xs"] .r-mg__file {
  display: none;
}
</style>
