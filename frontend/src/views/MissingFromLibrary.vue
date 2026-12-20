<script setup lang="ts">
// MissingFromLibrary: compare a curated checklist (pasted as
// "Title | Platform | IGDB id" lines) against the library. Each game shows
// as owned, owned on another platform, or missing. Read-only towards the
// library: checklists never add or remove games.
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useConfirm } from "@/composables/useConfirm";
import { usePageTitle } from "@/composables/usePageTitle";
import { useSnackbar } from "@/composables/useSnackbar";
import RequestGameDialog from "@/components/shared/RequestGameDialog.vue";
import { RButton, RDialog, REmptyState, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import checklistsApi, {
  type CatalogueEntry,
  type Checklist,
  type ChecklistComparison,
  type ChecklistStatus,
  type OwnedRom,
} from "@/services/api/checklists";
import gameRequestsApi from "@/services/api/gameRequests";
import { toError } from "@/utils/toError";

const { t } = useI18n();
const snackbar = useSnackbar();
const confirm = useConfirm();
usePageTitle(() => t("checklist.title"));

const checklists = ref<Checklist[]>([]);
const selectedId = ref<number | null>(null);
const comparison = ref<ChecklistComparison | null>(null);
const loading = ref(false);
const filter = ref<ChecklistStatus | "all">("missing");

// Editor dialog (create / edit)
const editorOpen = ref(false);
const editingId = ref<number | null>(null);
const form = ref({ name: "", description: "", text: "", default_platform: "" });

// rommking: requests go to ROMarr (hidden when it isn't configured).
const canRequest = ref(false);
void gameRequestsApi.enabled().then((v) => (canRequest.value = v));
const requestOpen = ref(false);
const requestPrefill = ref<{ title: string; platform: string }>({ title: "", platform: "" });
const requested = ref<Set<string>>(new Set());
function openRequest(title = "", platform = "") {
  requestPrefill.value = { title, platform };
  requestOpen.value = true;
}
function onRequested(title: string) {
  requested.value = new Set(requested.value).add(title.toLowerCase());
}

// rommking: CSV / spreadsheet import. Accepts a header row (title/name/game,
// platform/system/console, igdb/igdb_id) or plain columns in that order, with
// comma, semicolon or tab separators and "quoted, fields". Appends to the box.
function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function csvToLines(text: string): string {
  const rows = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!rows.length) return "";
  const first = rows[0]!;
  const sep = first.includes("\t") ? "\t" : first.split(";").length > first.split(",").length ? ";" : ",";
  let cols = { title: 0, platform: 1, igdb: 2 };
  const head = splitCsvLine(first, sep).map((h) => h.toLowerCase());
  const find = (names: string[]) => head.findIndex((h) => names.includes(h));
  const ti = find(["title", "name", "game", "game title", "game name"]);
  if (ti >= 0) {
    cols = {
      title: ti,
      platform: find(["platform", "system", "console"]),
      igdb: find(["igdb", "igdb_id", "igdb id"]),
    };
    rows.shift();
  }
  return rows
    .map((r) => {
      const c = splitCsvLine(r, sep);
      const title = (c[cols.title] ?? "").replace(/\|/g, "/");
      if (!title) return "";
      const platform = cols.platform >= 0 ? (c[cols.platform] ?? "") : "";
      const igdb = cols.igdb >= 0 ? (c[cols.igdb] ?? "").replace(/\D/g, "") : "";
      return [title, platform || (igdb ? "" : null), igdb || null]
        .filter((x) => x !== null)
        .join(" | ");
    })
    .filter(Boolean)
    .join("\n");
}

async function importCsv(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const lines = csvToLines(await file.text());
  if (!lines) {
    snackbar.error(t("checklist.import-csv-empty"));
    return;
  }
  const cur = form.value.text.trim();
  form.value.text = cur ? `${cur}\n${lines}` : lines;
  if (!form.value.name.trim()) form.value.name = file.name.replace(/\.[^.]+$/, "");
  { const n = lines.split("\n").length; snackbar.success(t("checklist.import-csv-done", { n }, n)); }
}
const saving = ref(false);

// rommking: ready-made catalogue (top-rated per platform, from IGDB).
const catalogueOpen = ref(false);
const catalogueItems = ref<CatalogueEntry[]>([]);
const catalogueSize = ref<Record<number, number>>({});
const catalogueBusy = ref<number | null>(null);
async function openCatalogue() {
  catalogueOpen.value = true;
  if (!catalogueItems.value.length) {
    try {
      catalogueItems.value = (await checklistsApi.catalogue()).data;
      catalogueSize.value = Object.fromEntries(catalogueItems.value.map((e) => [e.platform_id, 50]));
    } catch (e) {
      snackbar.error(toError(e).message);
    }
  }
}
async function addFromCatalogue(entry: CatalogueEntry) {
  catalogueBusy.value = entry.platform_id;
  try {
    const size = catalogueSize.value[entry.platform_id] ?? 50;
    const { data } = await checklistsApi.importCatalogue(entry.platform_id, size);
    catalogueOpen.value = false;
    await loadLists(data.id);
    snackbar.success(t("checklist.catalogue-added", { name: data.name }));
  } catch (e) {
    snackbar.error(toError(e).message);
  } finally {
    catalogueBusy.value = null;
  }
}

async function loadLists(selectId?: number) {
  const { data } = await checklistsApi.list();
  checklists.value = data;
  if (selectId) selectedId.value = selectId;
  else if (!data.some((c) => c.id === selectedId.value))
    selectedId.value = data[0]?.id ?? null;
}

watch(selectedId, async (id) => {
  comparison.value = null;
  if (id == null) return;
  loading.value = true;
  try {
    const { data } = await checklistsApi.compare(id);
    if (id === selectedId.value) comparison.value = data;
  } catch (error) {
    snackbar.error(toError(error).message);
  } finally {
    loading.value = false;
  }
});

onMounted(() => loadLists().catch((e) => snackbar.error(toError(e).message)));

const rows = computed(() =>
  (comparison.value?.items ?? []).filter(
    (i) => filter.value === "all" || i.status === filter.value,
  ),
);

const filters = computed(() => {
  const s = comparison.value?.summary;
  return [
    { id: "missing", label: t("checklist.missing"), n: s?.missing ?? 0 },
    { id: "other_platform", label: t("checklist.other-platform"), n: s?.other_platform ?? 0 },
    { id: "owned", label: t("checklist.owned"), n: s?.owned ?? 0 },
    { id: "all", label: t("common.all"), n: s?.total ?? 0 },
  ] as const;
});

const percentOwned = computed(() => {
  const s = comparison.value?.summary;
  return s && s.total ? Math.round((s.owned / s.total) * 100) : 0;
});

function openCreate() {
  editingId.value = null;
  form.value = { name: "", description: "", text: "", default_platform: "" };
  editorOpen.value = true;
}

function openEdit() {
  const c = checklists.value.find((x) => x.id === selectedId.value);
  if (!c) return;
  editingId.value = c.id;
  form.value = { name: c.name, description: c.description, text: c.text, default_platform: "" };
  editorOpen.value = true;
}

async function save() {
  if (!form.value.name.trim()) return;
  saving.value = true;
  try {
    const { data } =
      editingId.value == null
        ? await checklistsApi.create(form.value)
        : await checklistsApi.update(editingId.value, form.value);
    editorOpen.value = false;
    await loadLists(data.id);
    // Re-run the comparison when the same list was edited.
    if (editingId.value === data.id) {
      selectedId.value = null;
      selectedId.value = data.id;
    }
  } catch (error) {
    snackbar.error(toError(error).message);
  } finally {
    saving.value = false;
  }
}

async function removeSelected() {
  const c = checklists.value.find((x) => x.id === selectedId.value);
  if (!c) return;
  const ok = await confirm({
    title: t("checklist.delete-title", { name: c.name }),
    body: t("checklist.delete-body"),
    confirmText: t("common.delete"),
    tone: "danger",
  });
  if (!ok) return;
  await checklistsApi.remove(c.id);
  await loadLists();
}

// Versions of one game (regions, copies) list once per platform.
function uniqueGames(roms: OwnedRom[]): OwnedRom[] {
  const seen = new Set<string>();
  return roms.filter((r) => {
    const key = `${r.platform_id}|${r.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function uniquePlatforms(roms: OwnedRom[]): OwnedRom[] {
  const seen = new Set<number>();
  return roms.filter((r) => (seen.has(r.platform_id) ? false : (seen.add(r.platform_id), true)));
}

const statusIcon: Record<ChecklistStatus, string> = {
  owned: "mdi-check-circle",
  other_platform: "mdi-swap-horizontal-circle",
  missing: "mdi-close-circle-outline",
};
</script>

<template>
  <div class="r-cl">
    <header class="r-cl__head">
      <div>
        <h1>{{ t("checklist.title") }}</h1>
        <p class="r-cl__sub">{{ t("checklist.subtitle") }}</p>
      </div>
      <div class="r-cl__head-actions">
        <RButton :to="{ name: ROUTES.MISSING_GAMES }" variant="outlined" prepend-icon="mdi-file-question-outline">
          {{ t("missingGames.nav") }}
        </RButton>
        <RButton v-if="canRequest" variant="outlined" prepend-icon="mdi-gift-outline" @click="openRequest()">
          {{ t("checklist.request-title") }}
        </RButton>
        <RButton variant="outlined" prepend-icon="mdi-trophy-outline" @click="openCatalogue">
          {{ t("checklist.catalogue") }}
        </RButton>
        <RButton variant="flat" prepend-icon="mdi-playlist-plus" @click="openCreate">
          {{ t("checklist.new") }}
        </RButton>
      </div>
    </header>

    <REmptyState
      v-if="checklists.length === 0"
      icon="mdi-format-list-checks"
      :title="t('checklist.empty')"
    />

    <div v-else class="r-cl__body">
      <nav class="r-cl__lists">
        <button
          v-for="c in checklists"
          :key="c.id"
          type="button"
          class="r-cl__list"
          :class="{ 'r-cl__list--on': c.id === selectedId }"
          @click="selectedId = c.id"
        >
          <span class="r-cl__list-name">{{ c.name }}</span>
          <span class="r-cl__list-n">{{ c.item_count }}</span>
        </button>
      </nav>

      <section class="r-cl__main">
        <div v-if="comparison" class="r-cl__summary">
          <div class="r-cl__meter">
            <div class="r-cl__meter-fill" :style="{ width: percentOwned + '%' }" />
          </div>
          <span>
            {{ t("checklist.summary", { owned: comparison.summary.owned, total: comparison.summary.total, pct: percentOwned }) }}
          </span>
          <span class="r-cl__actions">
            <RButton size="small" variant="text" prepend-icon="mdi-pencil" @click="openEdit">
              {{ t("common.edit") }}
            </RButton>
            <RButton size="small" variant="text" prepend-icon="mdi-delete-outline" @click="removeSelected">
              {{ t("common.delete") }}
            </RButton>
          </span>
        </div>
        <p v-if="comparison?.checklist.description" class="r-cl__desc">
          {{ comparison.checklist.description }}
        </p>

        <div class="r-cl__filters" role="tablist">
          <button
            v-for="f in filters"
            :key="f.id"
            type="button"
            role="tab"
            class="r-cl__filter"
            :class="{ 'r-cl__filter--on': filter === f.id }"
            :aria-selected="filter === f.id"
            @click="filter = f.id"
          >
            {{ f.label }} <span>{{ f.n }}</span>
          </button>
        </div>

        <p v-if="loading" class="r-cl__muted">{{ t("common.loading") }}</p>
        <REmptyState
          v-else-if="comparison && rows.length === 0"
          icon="mdi-check-all"
          :title="t('checklist.nothing-here')"
        />
        <ul v-else class="r-cl__rows">
          <li v-for="item in rows" :key="item.id" class="r-cl__row" :class="`r-cl__row--${item.status}`">
            <RIcon :icon="statusIcon[item.status]" size="20" class="r-cl__status" />
            <div class="r-cl__row-main">
              <div class="r-cl__title">
                {{ item.title }}
                <span v-if="item.platform_name || item.platform" class="r-cl__plat">
                  · {{ item.platform_name ?? item.platform }}
                </span>
              </div>
              <div v-if="item.status === 'owned'" class="r-cl__note">
                <RouterLink
                  v-for="r in uniqueGames(item.owned).slice(0, 3)"
                  :key="r.id"
                  :to="{ name: ROUTES.ROM, params: { rom: r.id } }"
                >{{ r.name }}</RouterLink>
                <span v-if="item.matched_by" class="r-cl__by">
                  {{ item.matched_by === "igdb" ? t("checklist.by-igdb") : t("checklist.by-title") }}
                </span>
              </div>
              <div v-else-if="item.status === 'other_platform'" class="r-cl__note">
                {{ t("checklist.owned-on") }}
                <template v-for="(r, i) in uniquePlatforms(item.elsewhere).slice(0, 4)" :key="r.id">
                  <RouterLink :to="{ name: ROUTES.ROM, params: { rom: r.id } }">{{ r.platform_name }}</RouterLink><span v-if="i < Math.min(uniquePlatforms(item.elsewhere).length, 4) - 1">, </span>
                </template>
              </div>
              <div v-else class="r-cl__note r-cl__muted">
                {{ t("checklist.not-in-library") }}
                <span v-if="item.platform && !item.platform_id"> · {{ t("checklist.unknown-platform", { p: item.platform }) }}</span>
              </div>
            </div>
            <RButton
              v-if="canRequest && item.status === 'missing'"
              class="r-cl__request"
              size="small"
              :variant="requested.has(item.title.toLowerCase()) ? 'text' : 'outlined'"
              :disabled="requested.has(item.title.toLowerCase())"
              :prepend-icon="requested.has(item.title.toLowerCase()) ? 'mdi-check' : 'mdi-gift-outline'"
              @click="openRequest(item.title, item.platform_name ?? item.platform ?? '')"
            >
              {{ requested.has(item.title.toLowerCase()) ? t("checklist.requested") : t("checklist.request") }}
            </RButton>
          </li>
        </ul>
      </section>
    </div>

    <RDialog v-model="catalogueOpen" icon="mdi-trophy-outline" :width="560" scroll-content cancelable>
      <template #header>
        <span>{{ t("checklist.catalogue-title") }}</span>
      </template>
      <template #content>
        <p class="r-cl__muted">{{ t("checklist.catalogue-hint") }}</p>
        <ul class="r-cl__cat">
          <li v-for="e in catalogueItems" :key="e.platform_id">
            <span class="r-cl__cat-name">{{ e.platform }}</span>
            <select
              v-model.number="catalogueSize[e.platform_id]"
              class="r-cl__cat-size"
              :aria-label="t('checklist.catalogue-size')"
            >
              <option v-for="n in e.sizes" :key="n" :value="n">{{ t("checklist.catalogue-top", { n }) }}</option>
            </select>
            <RButton
              size="small"
              variant="outlined"
              prepend-icon="mdi-plus"
              :loading="catalogueBusy === e.platform_id"
              :disabled="catalogueBusy !== null"
              @click="addFromCatalogue(e)"
            >
              {{ t("checklist.catalogue-add") }}
            </RButton>
          </li>
        </ul>
      </template>
    </RDialog>

    <RequestGameDialog
      v-model="requestOpen"
      :title="requestPrefill.title"
      :platform="requestPrefill.platform"
      @requested="onRequested"
    />

    <RDialog v-model="editorOpen" icon="mdi-format-list-checks" :width="640" scroll-content cancelable :cancel-disabled="saving">
      <template #header>
        <span>{{ editingId == null ? t("checklist.new") : t("checklist.edit") }}</span>
      </template>
      <template #content>
        <label class="r-cl__field">
          <span>{{ t("checklist.name") }}</span>
          <input v-model="form.name" type="text" maxlength="400" :placeholder="t('checklist.name-ph')" />
        </label>
        <label class="r-cl__field">
          <span>{{ t("checklist.description") }}</span>
          <input v-model="form.description" type="text" />
        </label>
        <label class="r-cl__field">
          <span>{{ t("checklist.default-platform") }}</span>
          <input v-model="form.default_platform" type="text" :placeholder="t('checklist.default-platform-ph')" />
        </label>
        <label class="r-cl__field">
          <span>{{ t("checklist.games") }}</span>
          <textarea v-model="form.text" rows="12" spellcheck="false" :placeholder="t('checklist.games-ph')" />
        </label>
        <p class="r-cl__muted">{{ t("checklist.games-hint") }}</p>
        <label class="r-cl__csv">
          <RIcon icon="mdi-file-delimited-outline" size="18" />
          <span>{{ t("checklist.import-csv") }}</span>
          <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" @change="importCsv" />
        </label>
        <p class="r-cl__muted">{{ t("checklist.import-csv-hint") }}</p>
      </template>
      <template #footer>
        <RButton variant="flat" :loading="saving" :disabled="!form.name.trim()" @click="save">
          {{ t("common.save") }}
        </RButton>
      </template>
    </RDialog>
  </div>
</template>

<style scoped>
.r-cl {
  padding: 24px var(--r-row-pad, 24px) 40px;
  max-width: 1200px;
  margin: 0 auto;
}
.r-cl__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 18px;
}
.r-cl__head h1 {
  margin: 0;
  font-size: 26px;
}
.r-cl__sub,
.r-cl__desc {
  margin: 4px 0 0;
  color: var(--r-color-fg-muted);
  font-size: 14px;
}
.r-cl__body {
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 20px;
  align-items: start;
}
.r-cl__lists {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.r-cl__list {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 12px;
  border: 0;
  border-radius: var(--r-radius-md, 8px);
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font: inherit;
}
.r-cl__list:hover {
  background: var(--r-color-surface);
}
.r-cl__list--on {
  background: var(--r-color-bg-elevated);
  font-weight: 600;
}
.r-cl__list-n {
  color: var(--r-color-fg-muted);
}
.r-cl__summary {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 14px;
}
.r-cl__meter {
  width: 160px;
  height: 8px;
  border-radius: 4px;
  background: var(--r-color-bg-elevated);
  overflow: hidden;
}
.r-cl__meter-fill {
  height: 100%;
  background: rgb(46 170 90);
}
.r-cl__actions {
  margin-left: auto;
  display: flex;
  gap: 4px;
}
.r-cl__filters {
  display: flex;
  gap: 6px;
  margin: 14px 0 10px;
  flex-wrap: wrap;
}
.r-cl__filter {
  border: 1px solid var(--r-color-border-strong, #444);
  background: transparent;
  color: inherit;
  border-radius: 16px;
  padding: 4px 12px;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
}
.r-cl__filter span {
  opacity: 0.7;
  margin-left: 4px;
}
.r-cl__filter--on {
  background: var(--r-color-bg-elevated);
  border-color: transparent;
  font-weight: 600;
}
.r-cl__rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.r-cl__row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 10px 14px;
  border-radius: var(--r-radius-md, 8px);
  background: var(--r-color-bg-elevated);
}
.r-cl__cat {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.r-cl__cat li {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  min-height: 44px;
}
.r-cl__cat-name {
  flex: 1 1 160px;
  min-width: 0;
}
.r-cl__cat-size {
  min-height: 36px;
  padding: 4px 8px;
  border-radius: 8px;
  border: 1px solid var(--r-color-border, rgb(255 255 255 / 0.2));
  background: var(--r-color-surface, rgb(255 255 255 / 0.04));
  color: inherit;
}
.r-cl__head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.r-cl__request {
  flex: none;
  align-self: center;
}
.r-cl__row--owned .r-cl__status {
  color: rgb(46 170 90);
}
.r-cl__row--other_platform .r-cl__status {
  color: rgb(242 183 5);
}
.r-cl__row--missing .r-cl__status {
  color: var(--r-color-fg-muted);
}
.r-cl__row-main {
  flex: 1;
  min-width: 0;
}
.r-cl__title {
  font-weight: 600;
}
.r-cl__plat {
  font-weight: 400;
  color: var(--r-color-fg-muted);
}
.r-cl__note {
  font-size: 13px;
  margin-top: 2px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
}
.r-cl__note a {
  color: inherit;
}
.r-cl__by {
  color: var(--r-color-fg-muted);
}
.r-cl__muted {
  color: var(--r-color-fg-muted);
  font-size: 13px;
}
.r-cl__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
  font-size: 13px;
}
.r-cl__field input,
.r-cl__csv {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 8px 14px;
  margin-top: 10px;
  border-radius: 10px;
  border: 1px dashed var(--r-color-border, rgb(255 255 255 / 0.25));
  cursor: pointer;
  position: relative;
}
.r-cl__csv input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.r-cl__field textarea {
  width: 100%;
  box-sizing: border-box;
  font: inherit;
  font-size: 14px;
  color: inherit;
  background: var(--r-color-bg-elevated);
  border: 1px solid var(--r-color-border-strong, #444);
  border-radius: 6px;
  padding: 8px 10px;
}
.r-cl__field textarea {
  font-family: ui-monospace, monospace;
  resize: vertical;
}
html[data-bp~="sm-and-down"] .r-cl__body {
  grid-template-columns: 1fr;
}
html[data-bp~="sm-and-down"] .r-cl__lists {
  flex-direction: row;
  overflow-x: auto;
}
html[data-bp~="sm-and-down"] .r-cl__head {
  flex-direction: column;
  align-items: stretch;
}
html[data-bp~="xs"] .r-cl__row {
  flex-wrap: wrap;
}
html[data-bp~="xs"] .r-cl__request {
  margin-left: 32px;
}
</style>
