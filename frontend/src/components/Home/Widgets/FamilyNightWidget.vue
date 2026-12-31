<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { RButton, RIcon } from "@/lib";
import FamilyNightDialog from "./FamilyNightDialog.vue";
import WidgetCard from "./WidgetCard.vue";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const open = ref(false);
</script>

<template>
  <WidgetCard :title="t('home.family-night')">
    <div class="family-night-widget">
      <RIcon icon="mdi-account-group-outline" size="32" aria-hidden="true" />
      <RButton variant="outlined" size="small" @click="open = true">
        {{ t("common.search") }}
      </RButton>
    </div>
  </WidgetCard>
  <FamilyNightDialog v-if="open" v-model="open" />
</template>

<style scoped>
.family-night-widget {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex: 1;
  color: var(--r-color-brand-primary);
}
</style>
