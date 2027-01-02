<script setup lang="ts">
// Version history for hacks and mods that get updated: each release with
// its date and what changed. Editors record new versions here.
import { computed, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RButton, RIcon, RTextField } from "@/lib";
import {
  createGameUpdate,
  deleteGameUpdate,
  editGameUpdate,
  type GameUpdate,
} from "@/services/api/gameUpdates";
import storeAuth from "@/stores/auth";
import { toBrowserLocale } from "@/utils";
import { parseNotes } from "@/utils/gameUpdates";

const props = defineProps<{ romId: number; updates: GameUpdate[] }>();
const emit = defineEmits<{ changed: [] }>();
const { t, locale } = useI18n();
const auth = storeAuth();
// Only admins record, edit or delete versions; everyone else reads them.
const canEdit = computed(
  () => auth.user?.oauth_scopes?.includes("users.write") ?? false,
);

const editing = ref<number | "new" | null>(null);
const version = ref("");
const title = ref("");
const notes = ref("");
const releasedOn = ref("");
const saving = ref(false);
const failed = ref(false);
const notesId = useId();
const dateId = useId();

function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function openForm(item: GameUpdate | null) {
  editing.value = item ? item.id : "new";
  version.value = item?.version ?? "";
  title.value = item?.title ?? "";
  notes.value = item?.notes.join("\n") ?? "";
  releasedOn.value = item?.released_on ?? today();
  failed.value = false;
}

watch(
  () => props.romId,
  () => {
    editing.value = null;
  },
);

async function save() {
  if (!version.value.trim() || !releasedOn.value || saving.value) return;
  saving.value = true;
  failed.value = false;
  const form = {
    version: version.value.trim(),
    title: title.value.trim(),
    notes: parseNotes(notes.value),
    released_on: releasedOn.value,
  };
  try {
    if (editing.value === "new") await createGameUpdate(props.romId, form);
    else if (editing.value != null) await editGameUpdate(editing.value, form);
    editing.value = null;
    emit("changed");
  } catch {
    failed.value = true;
  } finally {
    saving.value = false;
  }
}

async function remove(item: GameUpdate) {
  if (
    !window.confirm(
      t("rom.game-updates-delete-confirm", { version: item.version }),
    )
  )
    return;
  try {
    await deleteGameUpdate(item.id);
    emit("changed");
  } catch {
    failed.value = true;
  }
}

function releaseDate(value: string): string {
  // A plain date: read it as local midnight so it never shifts a day.
  return new Date(`${value}T00:00:00`).toLocaleDateString(
    toBrowserLocale(locale.value),
    {
      dateStyle: "medium",
    },
  );
}
</script>

<template>
  <section class="r-updates" :aria-label="t('rom.game-updates')">
    <p class="r-updates__intro">{{ t("rom.game-updates-intro") }}</p>

    <RButton
      v-if="canEdit && editing !== 'new'"
      class="r-updates__add"
      prepend-icon="mdi-plus"
      variant="outlined"
      @click="openForm(null)"
    >
      {{ t("rom.game-updates-add") }}
    </RButton>

    <form
      v-if="editing !== null"
      class="r-updates__form"
      @submit.prevent="save"
    >
      <div class="r-updates__row">
        <RTextField
          v-model="version"
          :label="t('rom.game-updates-version')"
          :maxlength="40"
          hide-details
        />
        <label :for="dateId" class="r-updates__field">
          {{ t("rom.game-updates-released") }}
          <input :id="dateId" v-model="releasedOn" type="date" required />
        </label>
      </div>
      <RTextField
        v-model="title"
        :label="t('rom.game-updates-headline')"
        :maxlength="120"
        hide-details
      />
      <label :for="notesId" class="r-updates__field">
        {{ t("rom.game-updates-notes") }}
        <textarea
          :id="notesId"
          v-model="notes"
          rows="6"
          :placeholder="t('rom.game-updates-notes-hint')"
        />
      </label>
      <p v-if="failed" role="alert" class="r-updates__error">
        {{ t("rom.game-updates-error") }}
      </p>
      <div class="r-updates__actions">
        <RButton variant="text" @click="editing = null">
          {{ t("common.cancel") }}
        </RButton>
        <RButton
          type="submit"
          prepend-icon="mdi-content-save-outline"
          :loading="saving"
          :disabled="!version.trim() || !releasedOn"
        >
          {{ t("common.save") }}
        </RButton>
      </div>
    </form>

    <p v-if="!updates.length && editing === null" class="r-updates__empty">
      {{ t("rom.game-updates-empty") }}
    </p>

    <ol class="r-updates__list">
      <li
        v-for="(item, index) in updates"
        :key="item.id"
        class="r-updates__entry"
        :class="{ 'r-updates__entry--latest': index === 0 }"
      >
        <header class="r-updates__head">
          <RIcon
            :icon="index === 0 ? 'mdi-new-box' : 'mdi-history'"
            size="20"
          />
          <h3 class="r-updates__version">{{ item.version }}</h3>
          <span v-if="index === 0" class="r-updates__badge">
            {{ t("rom.game-updates-latest") }}
          </span>
          <time class="r-updates__date" :datetime="item.released_on">
            {{ releaseDate(item.released_on) }}
          </time>
        </header>
        <p v-if="item.title" class="r-updates__title">{{ item.title }}</p>
        <ul v-if="item.notes.length" class="r-updates__notes">
          <li v-for="(line, lineIndex) in item.notes" :key="lineIndex">
            {{ line }}
          </li>
        </ul>
        <div v-if="canEdit" class="r-updates__actions">
          <RButton
            size="small"
            variant="text"
            prepend-icon="mdi-pencil-outline"
            @click="openForm(item)"
          >
            {{ t("common.edit") }}
          </RButton>
          <RButton
            size="small"
            variant="text"
            prepend-icon="mdi-delete-outline"
            @click="remove(item)"
          >
            {{ t("common.delete") }}
          </RButton>
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.r-updates {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-3);
}
.r-updates__intro,
.r-updates__empty {
  margin: 0;
  color: var(--r-color-fg-secondary);
}
.r-updates__add {
  align-self: flex-start;
}
.r-updates__form,
.r-updates__entry {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  padding: var(--r-space-4);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
}
.r-updates__entry--latest {
  border-color: var(--r-color-brand-primary);
}
.r-updates__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--r-space-2);
  align-items: end;
}
.r-updates__field {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-1);
  color: var(--r-color-fg-secondary);
  font-size: 0.875rem;
}
.r-updates__field input,
.r-updates__field textarea {
  width: 100%;
  padding: var(--r-space-2);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  background: var(--r-color-bg);
  color: var(--r-color-fg);
  font: inherit;
  color-scheme: light dark;
}
.r-updates__list {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-updates__head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--r-space-2);
}
.r-updates__version {
  margin: 0;
  font-size: 1.05rem;
}
.r-updates__badge {
  padding: 2px var(--r-space-2);
  border-radius: var(--r-radius-full);
  background: var(--r-color-brand-primary);
  color: var(--r-color-brand-on-primary);
  font-size: 0.75rem;
  font-weight: 600;
}
.r-updates__date {
  margin-left: auto;
  color: var(--r-color-fg-secondary);
  font-size: 0.875rem;
}
.r-updates__title {
  margin: 0;
  font-weight: 600;
}
.r-updates__notes {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-1);
  margin: 0;
  padding-left: 1.25rem;
}
.r-updates__error {
  margin: 0;
  color: var(--r-color-status-base-danger);
}
.r-updates__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--r-space-2);
}
html[data-bp~="xs"] .r-updates__row {
  grid-template-columns: 1fr;
}
html[data-bp~="xs"] .r-updates__date {
  margin-left: 0;
  width: 100%;
}
</style>
