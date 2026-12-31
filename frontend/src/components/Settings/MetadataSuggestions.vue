<script setup lang="ts">
// MetadataSuggestions (rommking): values for games missing a field, taken
// from the same game on another platform or from other games in its series.
// Nothing is saved until the administrator applies a suggestion.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RCheckbox, RIcon, RSelect, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import metadataApi, {
  SUGGESTION_FIELDS,
  type MetadataSuggestion,
  type SuggestionField,
} from "@/services/api/metadataManager";
import { metadataFieldLabel } from "@/utils/metadataFields";
import { toError } from "@/utils/toError";

const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const snackbar = useSnackbar();

const field = ref<SuggestionField>("genres");
const items = ref<MetadataSuggestion[]>([]);
const count = ref(0);
const loading = ref(false);
const saving = ref(false);
const failed = ref(false);
const selected = ref<number[]>([]);

const fields = computed(() =>
  SUGGESTION_FIELDS.map((value) => ({
    title: metadataFieldLabel(value, t),
    value,
  })),
);
const allSelected = computed(
  () => items.value.length > 0 && selected.value.length === items.value.length,
);

async function load() {
  loading.value = true;
  failed.value = false;
  try {
    const data = await metadataApi.suggestions(field.value);
    items.value = data.items;
    count.value = data.count;
    selected.value = [];
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
watch(field, () => void load(), { immediate: true });

function toggle(id: number, checked: boolean) {
  selected.value = checked
    ? [...new Set([...selected.value, id])]
    : selected.value.filter((value) => value !== id);
}

function selectAll() {
  selected.value = allSelected.value ? [] : items.value.map((item) => item.id);
}

function reason(item: MetadataSuggestion) {
  return item.reason === "same-game"
    ? t("settings.metadata-suggestions-same-game", {
        platform: item.donor_platform,
      })
    : t("settings.metadata-suggestions-series", { game: item.donor });
}

async function apply(chosen: MetadataSuggestion[]) {
  if (!chosen.length || saving.value) return;
  saving.value = true;
  try {
    const result = await metadataApi.applySuggestions(
      chosen.map((item) => ({
        rom_id: item.id,
        field: item.field,
        values: item.values,
      })),
    );
    snackbar.success(t("settings.metadata-suggestions-saved", result));
    emit("changed");
    await load();
  } catch (e) {
    snackbar.error(toError(e).message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="r-metadata-tools__panel">
    <p>{{ t("settings.metadata-suggestions-intro") }}</p>
    <div class="r-metadata-tools__toolbar">
      <RSelect
        v-model="field"
        class="r-metadata-tools__field"
        :items="fields"
        :label="t('settings.metadata-suggestions-field')"
        variant="outlined"
        hide-details
        :disabled="loading || saving"
      />
      <RButton
        variant="outlined"
        size="small"
        prepend-icon="mdi-refresh"
        :loading="loading"
        :disabled="saving"
        @click="load"
      >
        {{ t("settings.doctor-refresh") }}
      </RButton>
    </div>
    <div v-if="loading && !items.length" class="r-metadata-tools__loading">
      <RSpinner />
    </div>
    <p v-else-if="failed" role="status">
      {{ t("settings.doctor-unavailable") }}
    </p>
    <p v-else-if="!items.length" role="status">
      {{ t("settings.metadata-suggestions-none") }}
    </p>
    <template v-else>
      <div class="r-metadata-tools__toolbar">
        <RButton
          variant="text"
          size="small"
          :disabled="saving"
          @click="selectAll"
        >
          {{
            t(
              allSelected
                ? "gallery.selection-deselect-all"
                : "gallery.selection-select-all",
            )
          }}
        </RButton>
        <span>{{
          t("gallery.selection-n-selected", { n: selected.length })
        }}</span>
        <RButton
          variant="flat"
          color="primary"
          size="small"
          prepend-icon="mdi-check-all"
          :loading="saving"
          :disabled="!selected.length"
          @click="apply(items.filter((item) => selected.includes(item.id)))"
        >
          {{ t("settings.metadata-suggestions-apply-selected") }}
        </RButton>
      </div>
      <p v-if="count > items.length">
        {{
          t("settings.metadata-suggestions-more", {
            shown: items.length,
            count,
          })
        }}
      </p>
      <ul class="r-metadata-tools__list">
        <li v-for="item in items" :key="item.id">
          <RCheckbox
            :model-value="selected.includes(item.id)"
            :disabled="saving"
            :label="item.name"
            :subtitle="item.platform"
            @update:model-value="(checked) => toggle(item.id, checked)"
          />
          <div class="r-metadata-tools__detail">
            <strong>{{ item.values.join(", ") }}</strong>
            <span>
              <RIcon
                :icon="
                  item.reason === 'same-game'
                    ? 'mdi-content-duplicate'
                    : 'mdi-format-list-numbered'
                "
                size="14"
              />
              {{ reason(item) }}
            </span>
          </div>
          <div class="r-metadata-tools__actions">
            <RButton
              variant="outlined"
              size="small"
              :disabled="saving"
              @click="apply([item])"
            >
              {{ t("common.apply") }}
            </RButton>
            <RouterLink
              :to="{ name: ROUTES.ROM, params: { rom: item.id } }"
              class="r-metadata-tools__link"
              :aria-label="t('common.open-item', { name: item.name })"
            >
              <RIcon icon="mdi-chevron-right" size="20" />
            </RouterLink>
          </div>
        </li>
      </ul>
    </template>
  </div>
</template>
