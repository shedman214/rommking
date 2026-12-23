<script setup lang="ts">
// MetadataKeysDialog (rommking): enter a metadata source's keys from
// Settings › Metadata sources instead of the container's environment.
// Saved keys win over the environment and apply straight away. Secrets
// are never sent back by the server, so a saved secret shows as "Saved"
// and an empty box keeps it; only account names are shown back.
import { computed, ref, watch } from "vue";
import { RButton, RDialog, RTextField } from "@/lib";
import api from "@/services/api";

interface CredentialField {
  key: string;
  secret: boolean;
  set: boolean;
  source: "saved" | "env" | null;
  value: string | null;
}

interface SourceCredentials {
  source: string;
  fields: CredentialField[];
}

const props = defineProps<{
  modelValue: boolean;
  source: string | null;
  name: string;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
  (e: "saved", source: string): void;
}>();

const LABELS: Record<string, { label: string; hint?: string }> = {
  IGDB_CLIENT_ID: { label: "Client ID" },
  IGDB_CLIENT_SECRET: { label: "Client secret" },
  SCREENSCRAPER_USER: { label: "Username" },
  SCREENSCRAPER_PASSWORD: { label: "Password" },
  SCREENSCRAPER_DEV_ID: {
    label: "Developer ID",
    hint: "From your own ScreenScraper developer account. Without it ScreenScraper refuses every request.",
  },
  SCREENSCRAPER_DEV_PASSWORD: { label: "Developer password" },
  MOBYGAMES_API_KEY: { label: "API key" },
  RETROACHIEVEMENTS_API_KEY: {
    label: "Web API key",
    hint: "On retroachievements.org: Settings › Keys › Web API Key.",
  },
  STEAMGRIDDB_API_KEY: { label: "API key" },
  DEMOZOO_API_KEY: { label: "API key" },
};

const show = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit("update:modelValue", value),
});

const fields = ref<CredentialField[]>([]);
const values = ref<Record<string, string>>({});
const removed = ref<Record<string, boolean>>({});
const loading = ref(false);
const saving = ref(false);
const error = ref("");

function labelOf(key: string) {
  return LABELS[key]?.label ?? key;
}

function statusOf(field: CredentialField) {
  if (removed.value[field.key]) {
    return "Will be removed";
  }
  if (field.source === "saved") return "Saved here";
  if (field.source === "env") return "From container settings";
  return "Not set";
}

function placeholderOf(field: CredentialField) {
  if (!field.secret) return "Not set";
  return field.set ? "Leave empty to keep the current one" : "Not set";
}

async function load() {
  if (!props.source) return;
  loading.value = true;
  error.value = "";
  values.value = {};
  removed.value = {};
  try {
    const { data } = await api.get<SourceCredentials[]>(
      "/rommking/metadata-credentials",
    );
    const entry = data.find((item) => item.source === props.source);
    fields.value = entry?.fields ?? [];
    for (const field of fields.value) {
      values.value[field.key] = field.secret ? "" : (field.value ?? "");
    }
  } catch {
    error.value = "Couldn't load the keys. Only admins can change them.";
    fields.value = [];
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.modelValue, props.source],
  ([open]) => {
    if (open) void load();
  },
  { immediate: true },
);

const changes = computed(() => {
  const out: Record<string, string | null> = {};
  for (const field of fields.value) {
    const typed = (values.value[field.key] ?? "").trim();
    if (removed.value[field.key]) {
      out[field.key] = null;
    } else if (field.secret ? typed !== "" : typed !== (field.value ?? "")) {
      out[field.key] = typed === "" ? null : typed;
    }
  }
  return out;
});

const hasChanges = computed(() => Object.keys(changes.value).length > 0);

function toggleRemove(key: string) {
  removed.value[key] = !removed.value[key];
  if (removed.value[key]) values.value[key] = "";
}

async function save() {
  if (!props.source || !hasChanges.value) return;
  saving.value = true;
  error.value = "";
  try {
    await api.put(`/rommking/metadata-credentials/${props.source}`, {
      values: changes.value,
    });
    emit("saved", props.source);
    show.value = false;
  } catch {
    error.value = "Couldn't save the keys. Try again.";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <RDialog
    v-model="show"
    icon="mdi-key-variant"
    width="520"
    scroll-content
    cancelable
  >
    <template #header>
      <span>{{ name }} keys</span>
    </template>
    <template #content>
      <form class="r-mkeys" autocomplete="off" @submit.prevent="save">
        <p class="r-mkeys__intro">
          Keys saved here are used instead of the container settings and apply
          straight away. Saved secrets are never shown again.
        </p>
        <p v-if="loading" class="r-mkeys__note">Loading…</p>
        <div
          v-for="field in fields"
          :key="field.key"
          class="r-mkeys__field"
          :data-key="field.key"
        >
          <div class="r-mkeys__head">
            <span class="r-mkeys__label">
              {{ labelOf(field.key) }}
            </span>
            <span
              class="r-mkeys__status"
              :data-state="
                removed[field.key] ? 'removed' : (field.source ?? 'none')
              "
            >
              {{ statusOf(field) }}
            </span>
          </div>
          <RTextField
            v-model="values[field.key]"
            :name="field.key"
            :aria-label="labelOf(field.key)"
            :type="field.secret ? 'password' : 'text'"
            :placeholder="placeholderOf(field)"
            :autocomplete="field.secret ? 'new-password' : 'off'"
            :disabled="saving || Boolean(removed[field.key])"
            :hint="LABELS[field.key]?.hint"
            variant="outlined"
            density="compact"
            :hide-details="LABELS[field.key]?.hint ? 'auto' : true"
          />
          <button
            v-if="field.source === 'saved'"
            type="button"
            class="r-mkeys__remove"
            :disabled="saving"
            @click="toggleRemove(field.key)"
          >
            {{
              removed[field.key]
                ? "Keep it"
                : "Remove the saved one (falls back to the container settings)"
            }}
          </button>
        </div>
        <p v-if="error" class="r-mkeys__error" role="alert">{{ error }}</p>
      </form>
    </template>
    <template #footer>
      <RButton
        variant="flat"
        prepend-icon="mdi-content-save-outline"
        :loading="saving"
        :disabled="!hasChanges || loading"
        @click="save"
      >
        Save
      </RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.r-mkeys {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.r-mkeys__intro,
.r-mkeys__note {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  line-height: 1.5;
}
.r-mkeys__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.r-mkeys__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.r-mkeys__label {
  font-size: 13px;
  font-weight: 600;
}
.r-mkeys__status {
  font-size: 12px;
  color: var(--r-color-fg-secondary);
}
.r-mkeys__status[data-state="saved"] {
  color: var(--r-color-success, var(--r-color-fg-secondary));
}
.r-mkeys__status[data-state="removed"] {
  color: var(--r-color-danger, var(--r-color-fg-secondary));
}
.r-mkeys__remove {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--r-color-fg-secondary);
  font-size: 12px;
  text-decoration: underline;
  cursor: pointer;
}
.r-mkeys__remove:disabled {
  cursor: default;
  opacity: 0.6;
}
.r-mkeys__error {
  margin: 0;
  color: var(--r-color-danger, var(--r-color-fg));
  font-size: 13px;
}
</style>
