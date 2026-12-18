<script setup lang="ts">
// RequestGameDialog (rommking): ask for a game that isn't in the library. The
// request goes to ROMarr, which monitors the game and searches for it; RomM
// adds it on the next scan. Pre-filled from a checklist row when opened there.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RDialog } from "@/lib";
import gameRequestsApi from "@/services/api/gameRequests";
import storePlatforms from "@/stores/platforms";
import { toError } from "@/utils/toError";

const props = defineProps<{
  modelValue: boolean;
  title?: string;
  platform?: string;
}>();
const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "requested", title: string): void;
}>();

const { t } = useI18n();
const snackbar = useSnackbar();
const platforms = storePlatforms();
const form = ref({ title: "", platform: "" });
const sending = ref(false);

watch(
  () => props.modelValue,
  (open) => {
    if (open) form.value = { title: props.title ?? "", platform: props.platform ?? "" };
  },
  { immediate: true },
);

const platformNames = computed(() =>
  [...new Set(platforms.allPlatforms.map((p) => p.display_name || p.name))].sort(),
);
const slugFor = (name: string) =>
  platforms.allPlatforms.find(
    (p) => p.display_name === name || p.name === name || p.custom_name === name,
  )?.slug ?? null;

async function send() {
  const title = form.value.title.trim();
  const platform = form.value.platform.trim();
  if (!title || !platform) return;
  sending.value = true;
  try {
    await gameRequestsApi.requestGame(title, platform, slugFor(platform));
    snackbar.success(t("checklist.request-sent", { title }));
    emit("requested", title);
    emit("update:modelValue", false);
  } catch (e) {
    snackbar.error(t("checklist.request-failed", { error: toError(e).message }));
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <RDialog
    :model-value="modelValue"
    icon="mdi-gift-outline"
    :width="520"
    cancelable
    :cancel-disabled="sending"
    @update:model-value="(v) => emit('update:modelValue', v)"
  >
    <template #header>
      <span>{{ t("checklist.request-title") }}</span>
    </template>
    <template #content>
      <p class="r-req__hint">{{ t("checklist.request-hint") }}</p>
      <label class="r-req__field">
        <span>{{ t("checklist.request-game") }}</span>
        <input v-model="form.title" type="text" maxlength="200" autocomplete="off" />
      </label>
      <label class="r-req__field">
        <span>{{ t("checklist.request-platform") }}</span>
        <input v-model="form.platform" type="text" list="r-req-platforms" maxlength="120" autocomplete="off" />
        <datalist id="r-req-platforms">
          <option v-for="n in platformNames" :key="n" :value="n" />
        </datalist>
      </label>
    </template>
    <template #footer>
      <RButton
        variant="flat"
        prepend-icon="mdi-send"
        :loading="sending"
        :disabled="!form.title.trim() || !form.platform.trim()"
        @click="send"
      >
        {{ t("checklist.request-send") }}
      </RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.r-req__hint {
  margin: 0 0 12px;
  color: var(--r-color-fg-secondary);
}
.r-req__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}
.r-req__field span {
  font-size: 13px;
  color: var(--r-color-fg-secondary);
}
.r-req__field input {
  width: 100%;
  min-height: 42px;
  padding: 8px 12px;
  border-radius: 8px;
  border: 1px solid var(--r-color-border, rgb(255 255 255 / 0.2));
  background: var(--r-color-surface, rgb(255 255 255 / 0.04));
  color: inherit;
  font: inherit;
}
</style>
