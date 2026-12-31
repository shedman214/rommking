<script setup lang="ts">
// Downloads all of the signed-in user's save data. It uses a plain link so
// the browser streams the zip to disk instead of holding it in memory.
// rommking: a second zip holds only the newest save of each game, named the
// way emulators look for them (the "Readable save export" layout).
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import { RButton } from "@/lib";
import storeAuth from "@/stores/auth";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const auth = storeAuth();
const canRead = computed(() => auth.scopes.includes("assets.read"));
</script>

<template>
  <SettingsSection
    v-if="canRead"
    :title="t('rom.save-data')"
    icon="mdi-content-save-outline"
  >
    <div class="r-save-data">
      <p class="r-save-data__description">
        {{ t("settings.save-data-description") }}
      </p>
      <RButton
        variant="outlined"
        size="small"
        prepend-icon="mdi-download"
        href="/api/export/save-data"
        download
      >
        {{ t("common.download") }}
      </RButton>
    </div>
    <div class="r-save-data r-save-data--readable">
      <p class="r-save-data__description">
        <b>{{ t("settings.save-data-readable") }}</b>
        {{ t("settings.save-data-readable-description") }}
      </p>
      <RButton
        variant="outlined"
        size="small"
        prepend-icon="mdi-folder-download-outline"
        href="/api/rommking/saves/export"
        download
        data-test="save-data-readable"
      >
        {{ t("common.download") }}
      </RButton>
    </div>
  </SettingsSection>
</template>

<style scoped>
.r-save-data {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--r-space-3);
  padding: 14px 16px;
}

.r-save-data--readable {
  border-top: 1px solid var(--r-color-panel-border);
}

.r-save-data__description {
  flex: 1 1 240px;
  margin: 0;
  color: var(--r-color-fg-muted);
}
</style>
