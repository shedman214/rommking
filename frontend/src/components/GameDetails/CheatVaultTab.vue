<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type {
  CheatCodePayload,
  CheatCodeSchema,
  SharedCheatCodeSchema,
} from "@/__generated__";
import { useClipboard } from "@/composables/useClipboard";
import { useConfirm } from "@/composables/useConfirm";
import { useSnackbar } from "@/composables/useSnackbar";
import { useUISettings } from "@/composables/useUISettings";
import { RButton, RCheckbox, RIcon, RSwitch, RTag, RTextField } from "@/lib";
import cheatCodes from "@/services/api/cheatCodes";
import storeAuth from "@/stores/auth";
import CheatCatalogPanel from "./CheatCatalogPanel.vue";
import CheatFinderPanel from "./CheatFinderPanel.vue";
import CheatHelpLine from "./CheatHelpLine.vue";
import { MAX_CHEAT_IMPORT, readableCode, sourceLink } from "./cheatFinder";
import { explainCheat } from "./cheatHelp";

type CheatEntry = Required<CheatCodeSchema>;
type CheatDraft = Required<CheatCodePayload> & { id: number | null };

const props = defineProps<{
  romId: number;
  gameName?: string;
  platformName?: string;
  gameRegion?: string;
}>();
const { t } = useI18n();
const auth = storeAuth();
const confirm = useConfirm();
const clipboard = useClipboard();
const snackbar = useSnackbar();
// Account-wide: share every cheat on every game, and start new ones public.
const { shareCheats } = useUISettings();
const shared = ref<SharedCheatCodeSchema[]>([]);
const sharing = ref(false);
const acknowledged = ref(false);
const favoritesOnly = ref(false);
const query = ref("");
const entries = ref<CheatEntry[]>([]);
const draft = ref<CheatDraft | null>(null);
const loading = ref(false);
const failed = ref(false);
const busy = ref(false);
const unlocked = computed(() => acknowledged.value && auth.user?.id != null);
const canWrite = computed(
  () => auth.user?.oauth_scopes?.includes("roms.user.write") ?? false,
);
let generation = 0;

function normalize(entry: CheatCodeSchema): CheatEntry {
  return {
    ...entry,
    category: entry.category ?? "",
    version: entry.version ?? "",
    favorite: entry.favorite ?? false,
    is_public: entry.is_public ?? false,
    description: entry.description ?? "",
    buttons: entry.buttons ?? "",
  };
}

function isCurrent(token: number) {
  return generation === token && unlocked.value;
}

async function load() {
  if (!unlocked.value || loading.value) return;
  const token = generation;
  loading.value = true;
  failed.value = false;
  try {
    const [mine, others] = await Promise.all([
      cheatCodes.list(props.romId),
      cheatCodes.shared(props.romId),
    ]);
    if (isCurrent(token)) {
      entries.value = mine.data.map(normalize);
      shared.value = others.data;
    }
  } catch {
    if (isCurrent(token)) failed.value = true;
  } finally {
    if (isCurrent(token)) loading.value = false;
  }
}

watch(
  [() => props.romId, () => auth.user?.id],
  () => {
    acknowledged.value = false;
    favoritesOnly.value = false;
    query.value = "";
  },
  { flush: "sync" },
);

watch(
  unlocked,
  (allowed) => {
    generation++;
    entries.value = [];
    shared.value = [];
    draft.value = null;
    busy.value = false;
    loading.value = false;
    failed.value = false;
    if (allowed) void load();
  },
  { flush: "sync" },
);
onBeforeUnmount(() => generation++);

// "Level 2" before "Level 10".
const naturalOrder = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});
const visibleEntries = computed(() => {
  const search = query.value.trim().toLocaleLowerCase();
  return entries.value
    .filter(
      (entry) =>
        (!favoritesOnly.value || entry.favorite) &&
        [entry.title, entry.category, entry.version, entry.code].some((value) =>
          value.toLocaleLowerCase().includes(search),
        ),
    )
    .sort(
      (a, b) =>
        Number(b.favorite) - Number(a.favorite) ||
        // Uncategorised codes ("Other codes") go after the named groups.
        Number(!a.category) - Number(!b.category) ||
        naturalOrder.compare(a.category, b.category) ||
        naturalOrder.compare(a.version, b.version) ||
        naturalOrder.compare(a.title, b.title),
    );
});

// rommking: a big import (a whole libretro file) would be a wall of cards.
// Saved codes are grouped by source and version; favourites come first and
// big groups start folded. Searching opens every group with a match.
const GROUP_OPEN_MAX = 6;
type CheatGroup = {
  key: string;
  label: string;
  entries: CheatEntry[];
  favorites: boolean;
};
const openGroups = ref<Record<string, boolean>>({});
const openCodes = ref<Set<number>>(new Set());
const groups = computed<CheatGroup[]>(() => {
  const favorites = visibleEntries.value.filter((entry) => entry.favorite);
  const byKey = new Map<string, CheatGroup>();
  for (const entry of visibleEntries.value) {
    if (entry.favorite) continue;
    const key = `${entry.category}\u0000${entry.version}`;
    let group = byKey.get(key);
    if (!group) {
      const label = [entry.category, entry.version].filter(Boolean).join(" · ");
      group = {
        key,
        label: label || t("rom.cheat-group-other"),
        entries: [],
        favorites: false,
      };
      byKey.set(key, group);
    }
    group.entries.push(entry);
  }
  const list = [...byKey.values()];
  if (favorites.length)
    list.unshift({
      key: "\u0000favorites",
      label: t("rom.cheat-group-favorites"),
      entries: favorites,
      favorites: true,
    });
  return list;
});
function groupOpen(group: CheatGroup): boolean {
  if (query.value.trim()) return true;
  return (
    openGroups.value[group.key] ??
    (group.favorites || group.entries.length <= GROUP_OPEN_MAX)
  );
}
function toggleGroup(group: CheatGroup) {
  openGroups.value = { ...openGroups.value, [group.key]: !groupOpen(group) };
}
function toggleCode(id: number) {
  const next = new Set(openCodes.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  openCodes.value = next;
}

function add() {
  draft.value = {
    id: null,
    title: "",
    code: "",
    category: "",
    version: "",
    favorite: false,
    is_public: Boolean(shareCheats.value),
    description: "",
    buttons: "",
  };
}

// The editor shows what the vault would say on its own, as a placeholder.
const draftGuess = computed(() => {
  const value = draft.value;
  if (!value?.title.trim()) return "";
  return explainCheat({ title: value.title, code: value.code }).what ?? "";
});

function payload(value: CheatDraft): CheatCodePayload {
  return {
    title: value.title.trim(),
    code: value.code.trim(),
    category: value.category.trim(),
    version: value.version.trim(),
    favorite: value.favorite,
    is_public: value.is_public,
    description: value.description.trim(),
    buttons: value.buttons.trim(),
  };
}

function replace(entry: CheatCodeSchema) {
  entries.value = [
    ...entries.value.filter((item) => item.id !== entry.id),
    normalize(entry),
  ];
}

async function save() {
  const value = draft.value;
  if (
    !unlocked.value ||
    !canWrite.value ||
    busy.value ||
    !value?.title.trim() ||
    !value.code.trim()
  )
    return;
  const token = generation;
  const romId = props.romId;
  busy.value = true;
  try {
    const { data } =
      value.id === null
        ? await cheatCodes.create(romId, payload(value))
        : await cheatCodes.update(romId, value.id, payload(value));
    if (isCurrent(token)) {
      replace(data);
      draft.value = null;
    }
  } catch {
    if (isCurrent(token)) snackbar.error(t("common.unknown-error"));
  } finally {
    if (isCurrent(token)) busy.value = false;
  }
}

async function saveReferences(references: CheatCodePayload[]) {
  if (
    !unlocked.value ||
    !canWrite.value ||
    busy.value ||
    loading.value ||
    failed.value
  )
    return;
  const token = generation;
  const romId = props.romId;
  busy.value = true;
  try {
    for (const reference of references.slice(0, MAX_CHEAT_IMPORT)) {
      if (!isCurrent(token) || !canWrite.value) break;
      if (entries.value.some((entry) => entry.code === reference.code))
        continue;
      const { data } = await cheatCodes.create(romId, reference);
      if (isCurrent(token)) replace(data);
    }
  } catch {
    if (isCurrent(token)) snackbar.error(t("common.unknown-error"));
  } finally {
    if (isCurrent(token)) busy.value = false;
  }
}

// Applies to every game: flips all of the user's cheats and sets the default.
async function setShareAll(value: boolean) {
  if (!unlocked.value || !canWrite.value || sharing.value) return;
  const token = generation;
  sharing.value = true;
  try {
    const { data } = await cheatCodes.setSharing(value);
    shareCheats.value = value;
    if (isCurrent(token)) {
      entries.value = entries.value.map((entry) => ({
        ...entry,
        is_public: value,
      }));
      snackbar.success(t("rom.cheat-share-updated", { n: data.updated }));
    }
  } catch {
    if (isCurrent(token)) snackbar.error(t("common.unknown-error"));
  } finally {
    sharing.value = false;
  }
}

async function saveShared(entry: SharedCheatCodeSchema) {
  await saveReferences([
    {
      title: entry.title,
      code: entry.code,
      category: entry.category,
      version: entry.version,
      favorite: false,
      is_public: false,
      description: entry.description ?? "",
      buttons: entry.buttons ?? "",
    },
  ]);
}

async function toggleFavorite(entry: CheatEntry) {
  if (!unlocked.value || !canWrite.value || busy.value) return;
  const token = generation;
  busy.value = true;
  try {
    const { data } = await cheatCodes.update(
      props.romId,
      entry.id,
      payload({ ...entry, favorite: !entry.favorite }),
    );
    if (isCurrent(token)) replace(data);
  } catch {
    if (isCurrent(token)) snackbar.error(t("common.unknown-error"));
  } finally {
    if (isCurrent(token)) busy.value = false;
  }
}

async function remove(entry: CheatEntry) {
  if (!unlocked.value || !canWrite.value || busy.value) return;
  const token = generation;
  const romId = props.romId;
  const ok = await confirm({
    title: t("common.delete"),
    body: entry.title,
    confirmText: t("common.delete"),
    tone: "danger",
  });
  if (!ok || !isCurrent(token) || busy.value || !canWrite.value) return;
  busy.value = true;
  try {
    await cheatCodes.remove(romId, entry.id);
    if (isCurrent(token)) {
      entries.value = entries.value.filter((item) => item.id !== entry.id);
      if (draft.value?.id === entry.id) draft.value = null;
    }
  } catch {
    if (isCurrent(token)) snackbar.error(t("common.unknown-error"));
  } finally {
    if (isCurrent(token)) busy.value = false;
  }
}
</script>

<template>
  <section class="r-cheat-vault">
    <div class="r-cheat-vault__notice">
      <h3>
        <RIcon icon="mdi-shield-alert-outline" size="20" />
        {{ t("rom.cheat-vault") }}
      </h3>
      <p>{{ t("rom.cheat-warning") }}</p>
      <RButton
        href="https://docs.retroachievements.org/guidelines/users/global-leaderboard-and-achievement-hunting-rules"
        target="_blank"
        rel="noopener noreferrer"
        variant="text"
        prepend-icon="mdi-open-in-new"
      >
        {{ t("rom.cheat-rules") }}
      </RButton>
      <RCheckbox v-model="acknowledged" :label="t('rom.cheat-acknowledge')" />
    </div>

    <template v-if="unlocked">
      <p class="r-cheat-vault__storage">{{ t("rom.cheat-storage") }}</p>
      <div class="r-cheat-vault__sharing">
        <RSwitch
          :model-value="Boolean(shareCheats)"
          :label="t('rom.cheat-share-all')"
          :disabled="sharing || !canWrite || loading || failed"
          @update:model-value="setShareAll(Boolean($event))"
        />
        <p>{{ t("rom.cheat-share-all-info") }}</p>
      </div>
      <CheatFinderPanel
        v-if="gameName"
        :key="`${romId}:${auth.user?.id}`"
        :rom-id="romId"
        :game="gameName"
        :platform="platformName || ''"
        :region="gameRegion || ''"
        :disabled="busy || loading || failed || !canWrite || draft !== null"
        :existing-codes="entries.map((entry) => entry.code)"
        :public-default="Boolean(shareCheats)"
        @save="saveReferences"
      />
      <p v-if="loading" role="status">{{ t("common.loading-ellipsis") }}</p>
      <RButton v-else-if="failed" variant="outlined" @click="load">
        {{ t("common.try-again") }}
      </RButton>
      <div class="r-cheat-vault__toolbar">
        <RTextField
          v-model="query"
          :label="t('common.search')"
          prepend-inner-icon="mdi-magnify"
          clearable
        />
        <RButton
          :active="favoritesOnly"
          variant="outlined"
          prepend-icon="mdi-star-outline"
          @click="favoritesOnly = !favoritesOnly"
        >
          {{ t("rom.cheat-favorites-only") }}
        </RButton>
        <RButton
          color="primary"
          prepend-icon="mdi-plus"
          :disabled="draft !== null || busy || loading || failed || !canWrite"
          @click="add"
        >
          {{ t("common.add") }}
        </RButton>
      </div>

      <div v-if="draft" class="r-cheat-vault__entry">
        <RTextField
          v-model="draft.title"
          :label="t('common.name')"
          :maxlength="120"
        />
        <RTextField
          v-model="draft.category"
          :label="t('rom.cheat-category')"
          :maxlength="80"
        />
        <RTextField
          v-model="draft.version"
          :label="t('rom.cheat-version')"
          :maxlength="120"
        />
        <RTextField
          v-model="draft.code"
          :label="t('rom.cheat-code')"
          :maxlength="4096"
          multiline
          mono
        />
        <RTextField
          v-model="draft.description"
          :label="t('rom.cheat-what')"
          :placeholder="draftGuess"
          :maxlength="500"
          multiline
        />
        <RTextField
          v-model="draft.buttons"
          :label="t('rom.cheat-buttons')"
          :hint="t('rom.cheat-buttons-hint')"
          :maxlength="120"
        />
        <RSwitch
          v-model="draft.is_public"
          :label="
            draft.is_public
              ? t('rom.cheat-public-label')
              : t('rom.cheat-private-label')
          "
        />
        <div class="r-cheat-vault__actions">
          <RButton variant="text" :disabled="busy" @click="draft = null">
            {{ t("common.cancel") }}
          </RButton>
          <RButton
            color="primary"
            :loading="busy"
            :disabled="!draft.title.trim() || !draft.code.trim() || !canWrite"
            @click="save"
          >
            {{ t("common.save") }}
          </RButton>
        </div>
      </div>

      <p
        v-if="!loading && !failed && !visibleEntries.length"
        class="r-cheat-vault__storage"
      >
        {{ t("rom.cheat-empty") }}
      </p>
      <section
        v-for="group in groups"
        :key="group.key"
        class="r-cheat-vault__group"
        data-test="cheat-group"
      >
        <button
          type="button"
          class="r-cheat-vault__group-head"
          :aria-expanded="groupOpen(group)"
          @click="toggleGroup(group)"
        >
          <RIcon
            :icon="groupOpen(group) ? 'mdi-chevron-down' : 'mdi-chevron-right'"
            size="20"
          />
          <RIcon v-if="group.favorites" icon="mdi-star" size="16" />
          <span class="r-cheat-vault__group-label">{{ group.label }}</span>
          <span class="r-cheat-vault__group-count">{{
            group.entries.length
          }}</span>
        </button>
        <template v-if="groupOpen(group)">
          <article
            v-for="entry in group.entries"
            :key="entry.id"
            class="r-cheat-vault__entry r-cheat-vault__row"
          >
            <div class="r-cheat-vault__name">
              <strong>{{ entry.title }}</strong>
              <span v-if="group.favorites && (entry.category || entry.version)">
                {{
                  [entry.category, entry.version].filter(Boolean).join(" · ")
                }}
              </span>
              <RButton
                v-if="sourceLink(entry.code)"
                :href="sourceLink(entry.code) || undefined"
                target="_blank"
                rel="noopener noreferrer"
                variant="text"
                size="small"
                prepend-icon="mdi-open-in-new"
              >
                {{ t("rom.cheat-finder-link") }}
              </RButton>
              <pre
                v-else
                class="r-cheat-vault__code r-cheat-vault__code--row"
                :class="{
                  'r-cheat-vault__code--open': openCodes.has(entry.id),
                }"
                role="button"
                tabindex="0"
                :aria-expanded="openCodes.has(entry.id)"
                :title="t('rom.cheat-code-toggle')"
                @click="toggleCode(entry.id)"
                @keydown.enter.prevent="toggleCode(entry.id)"
                @keydown.space.prevent="toggleCode(entry.id)"
                >{{ readableCode(entry.code) }}</pre>
              <CheatHelpLine
                v-if="!sourceLink(entry.code)"
                :help="explainCheat(entry)"
              />
            </div>
            <div class="r-cheat-vault__row-actions">
              <RTag
                size="x-small"
                :tone="entry.is_public ? 'brand' : 'neutral'"
                :prepend-icon="
                  entry.is_public ? 'mdi-earth' : 'mdi-lock-outline'
                "
              >
                {{
                  entry.is_public
                    ? t("rom.cheat-public")
                    : t("rom.cheat-private")
                }}
              </RTag>
              <RButton
                icon="mdi-star-outline"
                :active="entry.favorite"
                :aria-label="
                  t(entry.favorite ? 'rom.remove-favorite' : 'rom.favorite')
                "
                variant="text"
                size="small"
                :disabled="busy || !canWrite || draft !== null"
                @click="toggleFavorite(entry)"
              />
              <RButton
                icon="mdi-content-copy"
                :aria-label="t('rom.cheat-copy')"
                :tooltip="t('rom.cheat-copy')"
                variant="text"
                size="small"
                @click="clipboard.copy(entry.code)"
              />
              <RButton
                icon="mdi-pencil-outline"
                :aria-label="t('common.edit')"
                :disabled="draft !== null || busy || !canWrite"
                variant="text"
                size="small"
                @click="draft = { ...entry }"
              />
              <RButton
                icon="mdi-delete-outline"
                :aria-label="t('common.delete')"
                variant="text"
                size="small"
                :disabled="busy || !canWrite"
                @click="remove(entry)"
              />
            </div>
          </article>
        </template>
      </section>
      <section class="r-cheat-vault__shared" data-test="cheat-shared">
        <h4>
          <RIcon icon="mdi-account-group-outline" size="18" />
          {{ t("rom.cheat-shared") }}
        </h4>
        <p v-if="!shared.length" class="r-cheat-vault__storage">
          {{ t("rom.cheat-shared-empty") }}
        </p>
        <article
          v-for="entry in shared"
          :key="`shared-${entry.id}`"
          class="r-cheat-vault__entry"
        >
          <div class="r-cheat-vault__name">
            <strong>{{ entry.title }}</strong>
            <span>
              {{
                [
                  t("rom.cheat-shared-by", { name: entry.owner }),
                  entry.category,
                  entry.version,
                ]
                  .filter(Boolean)
                  .join(" · ")
              }}
            </span>
          </div>
          <RButton
            v-if="sourceLink(entry.code)"
            :href="sourceLink(entry.code) || undefined"
            target="_blank"
            rel="noopener noreferrer"
            variant="outlined"
            prepend-icon="mdi-open-in-new"
          >
            {{ t("rom.cheat-finder-link") }}
          </RButton>
          <pre v-else class="r-cheat-vault__code">{{
            readableCode(entry.code)
          }}</pre>
          <CheatHelpLine
            v-if="!sourceLink(entry.code)"
            :help="explainCheat(entry)"
          />
          <div class="r-cheat-vault__actions">
            <RButton
              icon="mdi-content-copy"
              :aria-label="t('rom.cheat-copy')"
              :tooltip="t('rom.cheat-copy')"
              variant="text"
              @click="clipboard.copy(entry.code)"
            />
            <RButton
              variant="outlined"
              prepend-icon="mdi-content-save-outline"
              :disabled="
                busy ||
                !canWrite ||
                entries.some((mine) => mine.code === entry.code)
              "
              @click="saveShared(entry)"
            >
              {{ t("rom.cheat-save-mine") }}
            </RButton>
          </div>
        </article>
      </section>
      <CheatCatalogPanel :key="`${romId}:${auth.user?.id}`" :rom-id="romId" />
    </template>
  </section>
</template>

<style scoped>
.r-cheat-vault {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-3);
}
.r-cheat-vault__notice,
.r-cheat-vault__entry {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--r-space-2);
  padding: var(--r-space-4);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
}
.r-cheat-vault__notice {
  border-color: var(--r-color-status-base-warning);
}
.r-cheat-vault__notice h3 {
  display: flex;
  align-items: center;
  gap: var(--r-space-2);
  margin: 0;
}
.r-cheat-vault__notice p,
.r-cheat-vault__storage {
  margin: 0;
  color: var(--r-color-fg-secondary);
}
.r-cheat-vault__toolbar,
.r-cheat-vault__header,
.r-cheat-vault__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--r-space-2);
}
.r-cheat-vault__toolbar > :first-child,
.r-cheat-vault__name {
  flex: 1;
  min-width: 0;
}
.r-cheat-vault__name {
  display: flex;
  flex-direction: column;
  overflow-wrap: anywhere;
}
.r-cheat-vault__name span {
  color: var(--r-color-fg-secondary);
}
.r-cheat-vault__actions {
  justify-content: flex-end;
}
.r-cheat-vault__sharing,
.r-cheat-vault__shared {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
}
.r-cheat-vault__sharing {
  padding: var(--r-space-3) var(--r-space-4);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
}
.r-cheat-vault__sharing p {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-sm);
}
.r-cheat-vault__shared h4 {
  display: flex;
  align-items: center;
  gap: var(--r-space-2);
  margin: 0;
}
.r-cheat-vault__code {
  margin: 0;
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}
.r-cheat-vault__group {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
  overflow: hidden;
}
.r-cheat-vault__group-head {
  display: flex;
  align-items: center;
  gap: var(--r-space-2);
  width: 100%;
  padding: var(--r-space-2) var(--r-space-3);
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 600;
  text-align: start;
  cursor: pointer;
}
.r-cheat-vault__group-head:hover {
  background: color-mix(in srgb, var(--r-color-fg) 5%, transparent);
}
.r-cheat-vault__group-label {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.r-cheat-vault__group-count {
  padding: 0 var(--r-space-2);
  border-radius: 999px;
  background: color-mix(in srgb, var(--r-color-fg) 10%, transparent);
  font-size: var(--r-font-size-sm);
  font-weight: 500;
}
/* One compact row per saved code inside a group. */
.r-cheat-vault__row {
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--r-space-1) var(--r-space-2);
  padding: var(--r-space-2) var(--r-space-3);
  border: 0;
  border-top: 1px solid var(--r-color-border);
  border-radius: 0;
  background: none;
}
.r-cheat-vault__name {
  gap: 2px;
}
.r-cheat-vault__name > .r-btn {
  align-self: flex-start;
}
/* Phones: the buttons move under the text instead of squeezing it. */
.r-cheat-vault__row > .r-cheat-vault__name {
  flex: 1 1 16rem;
}
.r-cheat-vault__row-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}
.r-cheat-vault__code--row {
  padding: 0;
  border: 0;
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-sm);
  cursor: pointer;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.r-cheat-vault__code--row:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 2px;
}
.r-cheat-vault__code--open {
  display: block;
}
html[data-bp~="xs"] .r-cheat-vault__toolbar > :first-child {
  flex-basis: 100%;
}
</style>
