<script setup lang="ts">
// ExactDuplicateNotice: flags a game whose file is a byte-identical copy of
// another entry on the same platform (e.g. "Game (USA)" and "Game (USA) (1)"
// from a double import). Nothing is removed automatically: the user picks the
// copy to keep, the duplicate's saves, states, notes and play data move onto
// it, and the duplicate leaves the library. Its file is deleted only when the
// user ticks that box.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useCan } from "@/composables/useCan";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RCheckbox, RDialog, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/routeNames";
import duplicatesApi, { type ExactDuplicate } from "@/services/api/duplicates";
import { toError } from "@/utils/toError";

const props = defineProps<{ romId: number; fsName: string }>();

const { t } = useI18n();
const router = useRouter();
const snackbar = useSnackbar();
const canWrite = useCan("rom.upload");
const canDelete = useCan("rom.delete");
const canMerge = computed(() => canWrite.value && canDelete.value);

const dupes = ref<ExactDuplicate[]>([]);
const open = ref(false);
const keepId = ref<number | null>(null);
const deleteFile = ref(false);
const busy = ref(false);

watch(
  () => props.romId,
  async (id) => {
    dupes.value = [];
    try {
      const { data } = await duplicatesApi.getExactDuplicates(id);
      if (id === props.romId) dupes.value = data;
    } catch {
      // Not critical: the notice just stays hidden.
    }
  },
  { immediate: true },
);

const matchLabel = (m: string) =>
  m === "sha1" ? "SHA-1" : m === "md5" ? "MD5" : "CRC + size";

function start() {
  // Suggest a copy linked to RetroAchievements first.
  keepId.value = (dupes.value.find((d) => d.ra_id) ?? dupes.value[0])?.rom_id ?? null;
  deleteFile.value = false;
  open.value = true;
}

async function merge() {
  if (keepId.value == null) return;
  busy.value = true;
  try {
    const { data } = await duplicatesApi.mergeInto(
      props.romId,
      keepId.value,
      deleteFile.value,
    );
    if (data.deleted.failed_ids.length) {
      snackbar.error(data.deleted.errors.join(", "));
      return;
    }
    const moved = Object.values(data.moved).reduce((a, b) => a + b, 0);
    snackbar.success(t("rom.duplicate-merged", { n: moved }));
    open.value = false;
    void router.replace({ name: ROUTES.ROM, params: { rom: keepId.value } });
  } catch (error) {
    snackbar.error(toError(error).message);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div v-if="dupes.length" class="r-dupe" role="status">
    <RIcon icon="mdi-content-duplicate" size="18" class="r-dupe__icon" />
    <div class="r-dupe__text">
      <strong>{{ t("rom.duplicate-title") }}</strong>
      <span>
        {{ t("rom.duplicate-body") }}
        <template v-for="(d, i) in dupes" :key="d.rom_id">
          <RouterLink :to="{ name: ROUTES.ROM, params: { rom: d.rom_id } }">
            {{ d.fs_name }}</RouterLink
          >
          <span class="r-dupe__match"> ({{ matchLabel(d.match) }})</span
          ><span v-if="i < dupes.length - 1">, </span>
        </template>
      </span>
      <RouterLink
        v-if="canMerge"
        class="r-dupe__bulk"
        :to="{ name: ROUTES.LIBRARY_MANAGEMENT, query: { tab: 'duplicates' } }"
      >
        {{ t("settings.duplicates-bulk-link") }} →
      </RouterLink>
    </div>
    <RButton
      v-if="canMerge"
      size="small"
      variant="outlined"
      prepend-icon="mdi-call-merge"
      @click="start"
    >
      {{ t("rom.duplicate-merge") }}
    </RButton>

    <RDialog
      v-model="open"
      icon="mdi-call-merge"
      :width="560"
      cancelable
      :cancel-disabled="busy"
    >
      <template #header>
        <span>{{ t("rom.duplicate-merge-title") }}</span>
      </template>
      <template #content>
        <p class="r-dupe__p">
          {{ t("rom.duplicate-merge-intro", { name: fsName }) }}
        </p>
        <label
          v-for="d in dupes"
          :key="d.rom_id"
          class="r-dupe__choice"
        >
          <input v-model="keepId" type="radio" :value="d.rom_id" />
          <span>
            {{ t("rom.duplicate-keep", { name: d.fs_name }) }}
            <span v-if="d.ra_id" class="r-dupe__ra">🏆 RetroAchievements</span>
          </span>
        </label>
        <p class="r-dupe__p r-dupe__ra-note">{{ t("settings.duplicates-ra-note") }}</p>
        <RCheckbox
          v-model="deleteFile"
          class="r-dupe__check"
          :label="t('rom.duplicate-delete-file', { name: fsName })"
          hide-details
        />
        <p class="r-dupe__hint">
          {{
            deleteFile
              ? t("rom.duplicate-delete-file-on")
              : t("rom.duplicate-delete-file-off")
          }}
        </p>
      </template>
      <template #footer>
        <RButton
          variant="flat"
          :color="deleteFile ? 'error' : 'primary'"
          :loading="busy"
          :disabled="keepId == null"
          @click="merge"
        >
          {{ t("rom.duplicate-merge-confirm") }}
        </RButton>
      </template>
    </RDialog>
  </div>
</template>

<style scoped>
.r-dupe {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 10px 0 4px;
  padding: 10px 14px;
  border-radius: var(--r-radius-md, 8px);
  background: rgb(242 183 5 / 0.12);
  border: 1px solid rgb(242 183 5 / 0.35);
  font-size: 13px;
}
.r-dupe__icon {
  color: rgb(242 183 5);
}
/* Narrow screens wrap the button under the text: line it up with the text,
   not the icon (icon 18px + 10px gap). */
@media (max-width: 600px) {
  .r-dupe > .r-button {
    margin-left: 28px;
  }
}
.r-dupe__text {
  flex: 1;
  min-width: 220px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.r-dupe__text a {
  color: inherit;
  text-decoration: underline;
}
.r-dupe__match {
  opacity: 0.7;
}
.r-dupe__p {
  margin: 0 0 12px;
}
.r-dupe__choice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 6px 0;
  cursor: pointer;
}
.r-dupe__check {
  margin-top: 12px;
}
.r-dupe__hint {
  margin: 4px 0 0;
  font-size: 12px;
  opacity: 0.75;
}
.r-dupe__bulk {
  display: inline-block;
  margin-top: 4px;
  font-size: 12px;
}
.r-dupe__ra {
  margin-left: 6px;
  font-size: 11px;
  color: var(--r-color-overlay-gold, #e8b923);
  white-space: nowrap;
}
.r-dupe__ra-note {
  font-size: 12px;
  opacity: 0.8;
}
</style>
