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
import { RButton, RDialog, REmptyState, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import checklistsApi, {
  type Checklist,
  type ChecklistComparison,
  type ChecklistStatus,
  type OwnedRom,
} from "@/services/api/checklists";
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
const saving = ref(false);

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
      <RButton variant="flat" prepend-icon="mdi-playlist-plus" @click="openCreate">
        {{ t("checklist.new") }}
      </RButton>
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
          </li>
        </ul>
      </section>
    </div>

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
</style>
