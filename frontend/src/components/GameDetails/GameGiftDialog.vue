<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RButton, RDialog, RSelect } from "@/lib";
import { ROUTES } from "@/plugins/routeNames";
import {
  giftRecipients,
  sendGift,
  type GiftRecipient,
} from "@/services/api/gameGifts";
import storeAuth from "@/stores/auth";

const show = defineModel<boolean>({ required: true });
const props = defineProps<{ romId: number }>();
const { t } = useI18n();
const auth = storeAuth();
const recipients = ref<GiftRecipient[]>([]);
const recipientId = ref<number | null>(null);
const message = ref("");
const messageId = useId();
const loading = ref(false);
const saving = ref(false);
const failed = ref(false);
const sent = ref(false);
let generation = 0;
const items = computed(() =>
  recipients.value.map((user) => ({ title: user.username, value: user.id })),
);

watch(
  [show, () => props.romId, () => auth.user?.id],
  async ([open, id]) => {
    const token = ++generation;
    recipients.value = [];
    recipientId.value = null;
    message.value = "";
    failed.value = false;
    sent.value = false;
    saving.value = false;
    loading.value = false;
    if (!open) return;
    loading.value = true;
    try {
      const result = await giftRecipients(id);
      if (token === generation) recipients.value = result;
    } catch {
      if (token === generation) failed.value = true;
    } finally {
      if (token === generation) loading.value = false;
    }
  },
  { immediate: true },
);

async function send() {
  if (!recipientId.value || saving.value || sent.value) return;
  const token = generation;
  saving.value = true;
  failed.value = false;
  try {
    await sendGift(props.romId, recipientId.value, message.value.trim());
    if (token === generation) sent.value = true;
  } catch {
    if (token === generation) failed.value = true;
  } finally {
    if (token === generation) saving.value = false;
  }
}
</script>

<template>
  <RDialog v-model="show" icon="mdi-gift-outline" :width="480">
    <template #header>{{ t("gifts.send") }}</template>
    <template #content>
      <div class="r-gift-form">
        <p>{{ t("gifts.description") }}</p>
        <p v-if="loading">{{ t("common.loading") }}</p>
        <p v-else-if="sent" role="status">{{ t("gifts.sent") }}</p>
        <template v-else-if="recipients.length">
          <RSelect
            v-model="recipientId"
            :items="items"
            :label="t('gifts.recipient')"
            hide-details
          />
          <label :for="messageId" class="r-gift-form__note">
            {{ t("gifts.message") }}
            <textarea
              :id="messageId"
              v-model="message"
              maxlength="500"
              rows="4"
            />
          </label>
        </template>
        <p v-else-if="!failed">{{ t("gifts.no-recipients") }}</p>
        <p v-if="failed" role="alert">{{ t("gifts.error") }}</p>
      </div>
    </template>
    <template #footer>
      <RButton
        variant="text"
        :to="{ name: ROUTES.GAME_GIFTS }"
        @click="show = false"
      >
        {{ t("gifts.title") }}
      </RButton>
      <RButton
        v-if="!sent"
        color="primary"
        :disabled="!recipientId || loading || saving"
        :loading="saving"
        @click="send"
      >
        {{ t("gifts.send") }}
      </RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.r-gift-form {
  display: grid;
  gap: 16px;
}
.r-gift-form__note {
  display: grid;
  gap: 6px;
}
.r-gift-form__note textarea {
  width: 100%;
  padding: 10px;
  resize: vertical;
  border: 1px solid var(--r-color-panel-border);
  border-radius: var(--r-radius-sm);
  background: var(--r-color-surface);
  color: var(--r-color-fg);
  font: inherit;
}
</style>
