<script setup lang="ts">
// DuplicatesSection: every set of byte-identical ROM files in the library
// (same platform, same SHA-1), e.g. a game imported twice as "Game (USA)" and
// "Game (USA) (1)". Read-only: each entry links to its game page, where the
// duplicate notice offers to merge the copies (moving saves first).
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import { useCan } from "@/composables/useCan";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RCheckbox, RDialog, REmptyState, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import duplicatesApi from "@/services/api/duplicates";
import romApi from "@/services/api/rom";

interface Row {
  id: number;
  name: string;
  fsName: string;
  platform: string;
  /** Linked to RetroAchievements (achievements work for this copy). */
  raId: number | null;
}

const { t } = useI18n();
const snackbar = useSnackbar();
const canWrite = useCan("rom.upload");
const canDelete = useCan("rom.delete");
const canMerge = computed(() => canWrite.value && canDelete.value);
const loading = ref(true);
const error = ref("");
const groups = ref<Row[][]>([]);

// Which copy to keep: a clean, standard (No-Intro style) name beats a "(1)"
// re-import or a scene-style dump name ("0168 - Game (U)(SCZ)").
// rommking: a copy linked to RetroAchievements wins outright, so a merge
// never drops a game's achievements.
function keepScore(row: Row): number {
  const fsName = row.fsName;
  let score = row.raId ? -100 : 0;
  if (/\(\d+\)\.[^.]+$/.test(fsName)) score += 5; // "Game (USA) (1).7z"
  if (/^\d{3,4}\s*-\s/.test(fsName)) score += 3; // "0168 - Game"
  if (/\((U|E|J)\)|\[!\]|\((TrashMan|SCZ|Legacy)\)/i.test(fsName)) score += 3;
  if (/\((USA|Europe|Japan|World)/.test(fsName)) score -= 1;
  return score;
}

const mergeOpen = ref(false);
const keepChoice = ref<Record<number, number>>({});
const suggested = ref<Record<number, number>>({});
const deleteFiles = ref(false);
const merging = ref(false);
// rommking: which groups to merge (all ticked by default).
const include = ref<Record<number, boolean>>({});
const includedCount = computed(
  () => groups.value.filter((_, i) => include.value[i] !== false).length,
);
function setAll(on: boolean) {
  include.value = Object.fromEntries(groups.value.map((_, i) => [i, on]));
}
const progress = ref({ done: 0, total: 0 });

function openMergeAll() {
  keepChoice.value = Object.fromEntries(
    groups.value.map((g, i) => {
      const best = [...g].sort(
        (a, b) => keepScore(a) - keepScore(b) || a.id - b.id,
      )[0]!;
      return [i, best.id];
    }),
  );
  suggested.value = { ...keepChoice.value };
  deleteFiles.value = false;
  setAll(true);
  mergeOpen.value = true;
}

async function mergeAll() {
  merging.value = true;
  let merged = 0;
  const failed: string[] = [];
  const work = groups.value
    .map((group, i) => ({ group, i }))
    .filter(({ i }) => include.value[i] !== false);
  progress.value = {
    done: 0,
    total: work.reduce((n, { group }) => n + group.length - 1, 0),
  };
  for (const { group, i } of work) {
    const keep = keepChoice.value[i];
    for (const row of group) {
      if (row.id === keep || keep == null) continue;
      try {
        const { data } = await duplicatesApi.mergeInto(row.id, keep, deleteFiles.value);
        if (data.deleted.failed_ids.length) failed.push(row.fsName);
        else merged += 1;
      } catch {
        failed.push(row.fsName);
      }
      progress.value.done += 1;
    }
  }
  merging.value = false;
  mergeOpen.value = false;
  if (failed.length) snackbar.error(t("settings.duplicates-merge-failed", { names: failed.join(", ") }));
  else snackbar.success(t("settings.duplicates-merged", { n: merged }));
  await load();
}

async function load() {
  loading.value = true;
  error.value = "";

  try {
    const { data } = await duplicatesApi.getDuplicateGroups();
    const out: Row[][] = [];
    for (const ids of data) {
      const roms = await Promise.all(
        ids.map((romId) =>
          romApi
            .getRomSimple({ romId })
            .then(({ data: r }) => ({
              id: r.id,
              name: r.name ?? r.fs_name,
              fsName: r.fs_name,
              platform: r.platform_display_name,
              raId: r.ra_id ?? null,
            }))
            .catch(() => null),
        ),
      );
      const visible = roms.filter((r): r is Row => r !== null);
      if (visible.length > 1) out.push(visible);
    }
    groups.value = out;
  } catch (e) {
    error.value = String(e);
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <SettingsSection
    :title="t('settings.duplicates-title')"
    icon="mdi-content-duplicate"
  >
    <div class="r-dupes">
      <p class="r-dupes__intro">{{ t("settings.duplicates-intro") }}</p>
      <RButton
        v-if="canMerge && groups.length"
        class="r-dupes__merge-all"
        variant="outlined"
        size="small"
        prepend-icon="mdi-call-merge"
        @click="openMergeAll"
      >
        {{ t("settings.duplicates-merge-all") }}
      </RButton>
      <p v-if="loading" class="r-dupes__muted">{{ t("common.loading") }}</p>
      <p v-else-if="error" class="r-dupes__muted">{{ error }}</p>
      <REmptyState
        v-else-if="groups.length === 0"
        icon="mdi-check-circle-outline"
        :title="t('settings.duplicates-none')"
      />
      <ul v-else class="r-dupes__list">
        <li v-for="(group, i) in groups" :key="i" class="r-dupes__group">
          <div class="r-dupes__head">
            <RIcon icon="mdi-content-duplicate" size="16" />
            <strong>{{ group[0]!.name }}</strong>
            <span class="r-dupes__muted">· {{ group[0]!.platform }}</span>
          </div>
          <ul class="r-dupes__files">
            <li v-for="row in group" :key="row.id">
              <RouterLink :to="{ name: ROUTES.ROM, params: { rom: row.id } }">
                {{ row.fsName }}
              </RouterLink>
            </li>
          </ul>
        </li>
      </ul>
    </div>

    <RDialog v-model="mergeOpen" icon="mdi-call-merge" :width="620" scroll-content cancelable :cancel-disabled="merging">
      <template #header>
        <span>{{ t("settings.duplicates-merge-all") }}</span>
      </template>
      <template #content>
        <p class="r-dupes__intro">{{ t("settings.duplicates-merge-all-intro") }}</p>
        <div class="r-dupes__bulkbar">
          <span>{{ t("settings.duplicates-selected", { n: includedCount, total: groups.length }) }}</span>
          <RButton size="small" variant="text" @click="setAll(true)">{{ t("settings.duplicates-select-all") }}</RButton>
          <RButton size="small" variant="text" @click="setAll(false)">{{ t("settings.duplicates-select-none") }}</RButton>
        </div>
        <div
          v-for="(group, i) in groups"
          :key="i"
          class="r-dupes__pick"
          :class="{ 'r-dupes__pick--off': include[i] === false }"
        >
          <label class="r-dupes__include">
            <input
              type="checkbox"
              :checked="include[i] !== false"
              @change="include = { ...include, [i]: ($event.target as HTMLInputElement).checked }"
            />
            <strong>{{ group[0]!.name }} <span class="r-dupes__muted">· {{ group[0]!.platform }}</span></strong>
          </label>
          <label v-for="row in group" :key="row.id" class="r-dupes__choice">
            <input v-model="keepChoice[i]" type="radio" :name="`keep-${i}`" :value="row.id" :disabled="include[i] === false" />
            <span>
              {{ t("settings.duplicates-keep") }} <code>{{ row.fsName }}</code>
              <span v-if="row.raId" class="r-dupes__ra" :title="t('settings.duplicates-ra-title')">
                <RIcon icon="mdi-trophy" size="13" /> RetroAchievements
              </span>
              <span v-if="suggested[i] === row.id" class="r-dupes__suggest">{{ t("settings.duplicates-suggested") }}</span>
            </span>
          </label>
        </div>
        <p class="r-dupes__muted r-dupes__ra-note">{{ t("settings.duplicates-ra-note") }}</p>
        <RCheckbox v-model="deleteFiles" :label="t('settings.duplicates-delete-files')" hide-details />
        <p class="r-dupes__muted">
          {{ deleteFiles ? t("settings.duplicates-delete-files-on") : t("settings.duplicates-delete-files-off") }}
        </p>
      </template>
      <template #footer>
        <span v-if="merging" class="r-dupes__muted">
          {{ t("settings.duplicates-progress", { done: progress.done, total: progress.total }) }}
        </span>
        <RButton
          variant="flat"
          :color="deleteFiles ? 'error' : 'primary'"
          :loading="merging"
          :disabled="includedCount === 0"
          @click="mergeAll"
        >
          {{
            deleteFiles
              ? t("settings.duplicates-merge-delete-confirm", { n: includedCount })
              : t("settings.duplicates-merge-all-confirm", { n: includedCount })
          }}
        </RButton>
      </template>
    </RDialog>
  </SettingsSection>
</template>

<style scoped>
/* Same inset as the section header, so text and rows line up with it. */
.r-dupes {
  padding: 12px 16px 16px;
}
.r-dupes__merge-all {
  margin: 0 0 12px;
}
.r-dupes__pick {
  padding: 10px 0;
  border-bottom: 1px solid var(--r-color-border, rgb(128 128 128 / 0.2));
}
.r-dupes__choice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 6px;
  font-size: 13px;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.r-dupes__choice input {
  margin-top: 3px;
}
.r-dupes__intro {
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--r-color-fg-muted);
}
.r-dupes__muted {
  color: var(--r-color-fg-muted);
  font-size: 13px;
}
.r-dupes__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.r-dupes__group {
  padding: 10px 14px;
  border-radius: var(--r-radius-md, 8px);
  background: var(--r-color-bg-elevated);
}
.r-dupes__head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.r-dupes__files {
  margin: 6px 0 0 24px;
  padding: 0;
  font-size: 13px;
}
.r-dupes__files a {
  color: inherit;
}
.r-dupes__bulkbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-bottom: 8px;
}
.r-dupes__include {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  cursor: pointer;
}
.r-dupes__include input {
  width: 18px;
  height: 18px;
}
.r-dupes__pick--off {
  opacity: 0.5;
}
.r-dupes__ra {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 99px;
  font-size: 11px;
  color: var(--r-color-overlay-gold, #e8b923);
  border: 1px solid color-mix(in srgb, var(--r-color-overlay-gold, #e8b923) 60%, transparent);
  white-space: nowrap;
}
.r-dupes__suggest {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 99px;
  font-size: 11px;
  background: color-mix(in srgb, var(--r-color-brand-primary) 30%, transparent);
  white-space: nowrap;
}
.r-dupes__ra-note {
  margin: 4px 0 10px;
}
</style>
