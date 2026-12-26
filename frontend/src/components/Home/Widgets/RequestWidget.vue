<script setup lang="ts">
// rommking: RequestWidget: can't find a game? Ask for it from Home. Shown only
// when game requests are switched on; the request goes to ROMarr and the game
// arrives on the next scan.
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import RequestGameDialog from "@/components/shared/RequestGameDialog.vue";
import { RButton, RIcon } from "@/lib";
import gameRequestsApi from "@/services/api/gameRequests";
import WidgetCard from "./WidgetCard.vue";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const enabled = ref(false);
const open = ref(false);

onMounted(async () => {
  enabled.value = await gameRequestsApi.enabled();
});
</script>

<template>
  <WidgetCard v-if="enabled" :title="t('home.widget-request')" width="220px">
    <div class="r-widget-request__body">
      <div class="r-widget-request__text">
        <RIcon icon="mdi-magnify-plus-outline" size="16" />
        {{ t("home.widget-request-text") }}
      </div>
      <RButton
        size="small"
        variant="translucent"
        prepend-icon="mdi-send"
        class="r-widget-request__button"
        @click="open = true"
      >
        {{ t("home.widget-request-button") }}
      </RButton>
    </div>
    <RequestGameDialog v-model="open" />
  </WidgetCard>
</template>

<style scoped>
.r-widget-request__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

.r-widget-request__text {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 12px;
  line-height: 1.3;
  color: var(--r-color-fg-muted);
}

.r-widget-request__button {
  margin-top: auto;
  align-self: flex-start;
}
</style>
