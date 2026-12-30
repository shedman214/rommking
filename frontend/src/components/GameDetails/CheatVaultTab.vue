<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useClipboard } from "@/composables/useClipboard";
import { useConfirm } from "@/composables/useConfirm";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { RButton, RCheckbox, RIcon, RTextField } from "@/lib";
import storeAuth from "@/stores/auth";
import { uuidv7 } from "@/utils/uuid";

interface CheatEntry {
  id: string;
  title: string;
  code: string;
  category: string;
  version: string;
  favorite: boolean;
}

const props = defineProps<{ romId: number }>();
const { t } = useI18n();
const auth = storeAuth();
const confirm = useConfirm();
const clipboard = useClipboard();
const vault = useUserLocalStorage<Record<string, CheatEntry[]>>(
  "cheat-vault",
  {},
  { writeDefaults: false },
);
const acknowledged = ref(false);
const favoritesOnly = ref(false);
const query = ref("");
const draft = ref<CheatEntry | null>(null);
const entries = computed(() => vault.value[String(props.romId)] ?? []);
const unlocked = computed(() => acknowledged.value && auth.user?.id != null);

watch(
  [() => props.romId, () => auth.user?.id],
  () => {
    acknowledged.value = false;
    favoritesOnly.value = false;
    query.value = "";
    draft.value = null;
  },
  { flush: "sync" },
);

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
        a.category.localeCompare(b.category) ||
        a.title.localeCompare(b.title),
    );
});

function write(next: CheatEntry[]) {
  if (!unlocked.value) return;
  vault.value = { ...vault.value, [String(props.romId)]: next };
}

function add() {
  draft.value = {
    id: "",
    title: "",
    code: "",
    category: "",
    version: "",
    favorite: false,
  };
}

function save() {
  const value = draft.value;
  if (!unlocked.value || !value?.title.trim() || !value.code.trim()) return;
  const entry = {
    ...value,
    id: value.id || uuidv7(),
    title: value.title.trim(),
    code: value.code.trim(),
    category: value.category.trim(),
    version: value.version.trim(),
  };
  write([...entries.value.filter((item) => item.id !== entry.id), entry]);
  draft.value = null;
}

function toggleFavorite(entry: CheatEntry) {
  write(
    entries.value.map((item) =>
      item.id === entry.id ? { ...item, favorite: !item.favorite } : item,
    ),
  );
}

async function remove(entry: CheatEntry) {
  const romId = props.romId;
  const userId = auth.user?.id;
  const ok = await confirm({
    title: t("common.delete"),
    body: entry.title,
    confirmText: t("common.delete"),
    tone: "danger",
  });
  if (!ok || props.romId !== romId || auth.user?.id !== userId) return;
  write(entries.value.filter((item) => item.id !== entry.id));
  if (draft.value?.id === entry.id) draft.value = null;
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
          :disabled="draft !== null"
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
        <div class="r-cheat-vault__actions">
          <RButton variant="text" @click="draft = null">
            {{ t("common.cancel") }}
          </RButton>
          <RButton
            color="primary"
            :disabled="!draft.title.trim() || !draft.code.trim()"
            @click="save"
          >
            {{ t("common.save") }}
          </RButton>
        </div>
      </div>

      <p v-if="!visibleEntries.length" class="r-cheat-vault__storage">
        {{ t("rom.cheat-empty") }}
      </p>
      <article
        v-for="entry in visibleEntries"
        :key="entry.id"
        class="r-cheat-vault__entry"
      >
        <div class="r-cheat-vault__header">
          <div class="r-cheat-vault__name">
            <strong>{{ entry.title }}</strong>
            <span v-if="entry.category || entry.version">
              {{ [entry.category, entry.version].filter(Boolean).join(" · ") }}
            </span>
          </div>
          <RButton
            icon="mdi-star-outline"
            :active="entry.favorite"
            :aria-label="
              t(entry.favorite ? 'rom.remove-favorite' : 'rom.favorite')
            "
            variant="text"
            @click="toggleFavorite(entry)"
          />
        </div>
        <pre class="r-cheat-vault__code">{{ entry.code }}</pre>
        <div class="r-cheat-vault__actions">
          <RButton
            icon="mdi-content-copy"
            :aria-label="t('rom.cheat-copy')"
            :tooltip="t('rom.cheat-copy')"
            variant="text"
            @click="clipboard.copy(entry.code)"
          />
          <RButton
            icon="mdi-pencil-outline"
            :aria-label="t('common.edit')"
            :disabled="draft !== null"
            variant="text"
            @click="draft = { ...entry }"
          />
          <RButton
            icon="mdi-delete-outline"
            :aria-label="t('common.delete')"
            variant="text"
            @click="remove(entry)"
          />
        </div>
      </article>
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
.r-cheat-vault__code {
  margin: 0;
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}
html[data-bp~="xs"] .r-cheat-vault__toolbar > :first-child {
  flex-basis: 100%;
}
</style>
