<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import PageHeader from "@/components/shared/PageHeader.vue";
import { usePageTitle } from "@/composables/usePageTitle";
import { useRomSync } from "@/composables/useRomSync";
import { RButton, RTag } from "@/lib";
import { ROUTES } from "@/plugins/routeNames";
import {
  listGifts,
  updateGift,
  type GameGift,
  type GiftAction,
} from "@/services/api/gameGifts";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import storeCollections from "@/stores/collections";
import { giftActions } from "@/utils/gameGifts";

const { t } = useI18n();
usePageTitle(() => t("gifts.title"));
const auth = storeAuth();
const collections = storeCollections();
const { syncCachedRom } = useRomSync();
const gifts = ref<GameGift[]>([]);
const loading = ref(false);
const failed = ref(false);
const busy = ref(false);
let generation = 0;
const inbox = computed(() =>
  gifts.value.filter((gift) => gift.recipient_id === auth.user?.id),
);
const outbox = computed(() =>
  gifts.value.filter((gift) => gift.sender_id === auth.user?.id),
);
const sections = computed(() => [
  { key: "inbox", title: t("gifts.inbox"), items: inbox.value },
  { key: "outbox", title: t("gifts.outbox"), items: outbox.value },
]);
async function load() {
  const token = ++generation;
  gifts.value = [];
  loading.value = true;
  failed.value = false;
  try {
    const result = await listGifts();
    if (token === generation) gifts.value = result;
  } catch {
    if (token === generation) failed.value = true;
  } finally {
    if (token === generation) loading.value = false;
  }
}
watch(
  () => auth.user?.id,
  () => {
    void load();
  },
  { immediate: true },
);
function actions(gift: GameGift): GiftAction[] {
  return giftActions(gift, auth.user?.id);
}
async function change(gift: GameGift, status: GiftAction) {
  if (busy.value) return;
  const token = generation;
  busy.value = true;
  failed.value = false;
  try {
    await updateGift(gift.id, status);
    if (token !== generation) return;
    if (status === "accepted") {
      void collections.fetchSmartCollections().catch(() => {});
      // Only refresh the game cache for the same account.
      try {
        const { data } = await romApi.getRom({ romId: gift.rom_id });
        if (token === generation) syncCachedRom(data);
      } catch {
        // The gift already succeeded; a later page visit reloads the game.
      }
      if (token !== generation) return;
    }
    await load();
  } catch {
    if (token === generation) failed.value = true;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="r-gifts">
    <div class="r-gifts__header">
      <div class="r-gifts__intro">
        <PageHeader :title="t('gifts.title')" class="r-gifts__title" />
        <p>{{ t("gifts.description") }}</p>
      </div>
      <RButton
        variant="outlined"
        prepend-icon="mdi-refresh"
        :disabled="loading || busy"
        @click="load"
      >
        {{ t("gifts.refresh") }}
      </RButton>
    </div>
    <p v-if="loading">{{ t("common.loading") }}</p>
    <p v-if="failed" role="alert">{{ t("gifts.error") }}</p>
    <div v-if="!loading" class="r-gifts__columns">
      <section v-for="section in sections" :key="section.key">
        <h2>{{ section.title }}</h2>
        <p v-if="!section.items.length">{{ t("gifts.empty") }}</p>
        <article
          v-for="gift in section.items"
          :key="gift.id"
          class="r-gifts__card"
        >
          <div class="r-gifts__header">
            <router-link
              :to="{ name: ROUTES.ROM, params: { rom: String(gift.rom_id) } }"
            >
              {{ gift.name }}
            </router-link>
            <RTag :text="t('gifts.' + gift.status)" size="small" />
          </div>
          <p class="r-gifts__person">
            {{
              section.key === "inbox"
                ? t("gifts.from", { name: gift.sender_name })
                : t("gifts.to", { name: gift.recipient_name })
            }}
          </p>
          <p v-if="gift.message" class="r-gifts__message">{{ gift.message }}</p>
          <div v-if="actions(gift).length" class="r-gifts__actions">
            <RButton
              v-for="action in actions(gift)"
              :key="action"
              variant="outlined"
              size="small"
              :disabled="busy"
              @click="change(gift, action)"
            >
              {{ t("gifts.action-" + action) }}
            </RButton>
          </div>
        </article>
      </section>
    </div>
  </main>
</template>

<style scoped>
.r-gifts {
  padding: 24px;
  max-width: 1200px;
  margin: auto;
}
.r-gifts__header,
.r-gifts__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.r-gifts__intro {
  flex: 1 1 240px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.r-gifts__intro .r-gifts__title {
  padding-bottom: var(--r-space-1);
}
.r-gifts__intro p {
  color: var(--r-color-fg-secondary);
  line-height: var(--r-line-height-normal);
}
.r-gifts__columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px;
  margin-top: 24px;
}
.r-gifts__card {
  display: grid;
  gap: 10px;
  background: var(--r-color-panel);
  border: 1px solid var(--r-color-panel-border);
  border-radius: var(--r-radius-sm);
  padding: 16px;
  margin-top: 12px;
  overflow-wrap: anywhere;
}
.r-gifts__card a {
  color: var(--r-color-brand-primary);
  font-weight: 600;
}
.r-gifts__person {
  color: var(--r-color-fg-secondary);
}
.r-gifts__message {
  white-space: pre-wrap;
}
html[data-bp~="xs"] .r-gifts {
  padding: 12px;
}
html[data-bp~="xs"] .r-gifts__columns {
  grid-template-columns: minmax(0, 1fr);
}
</style>
