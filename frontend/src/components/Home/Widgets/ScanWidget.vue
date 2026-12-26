<script setup lang="ts">
// rommking: ScanWidget: for admins, how a running library scan is getting on
// (platforms done, games found and added), or a way in to scan and to Library
// health when nothing is running. Reads the scan state the app layout already
// keeps live for anyone allowed to run tasks, so it costs no requests.
import { storeToRefs } from "pinia";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import storeAuth from "@/stores/auth";
import storeScanning from "@/stores/scanning";
import WidgetCard from "./WidgetCard.vue";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const auth = storeAuth();
const { scanning, scanStats } = storeToRefs(storeScanning());

const canScan = computed(() => auth.scopes.includes("tasks.run"));

const done = computed(() => scanStats.value.scanned_platforms ?? 0);
const total = computed(() => scanStats.value.total_platforms ?? 0);
const percent = computed(() =>
  total.value > 0
    ? Math.min(100, Math.round((done.value / total.value) * 100))
    : 0,
);
</script>

<template>
  <WidgetCard v-if="canScan" :title="t('home.widget-scan')" width="240px">
    <template v-if="scanning">
      <router-link
        class="r-widget-scan__body"
        :to="{ name: ROUTES.SCAN }"
        :title="t('home.widget-scan-open')"
      >
        <div class="r-widget-scan__head">
          <RIcon icon="mdi-radar" size="14" class="r-widget-scan__spin" />
          {{ t("home.widget-scan-platforms", { done, total }) }}
        </div>
        <div
          class="r-widget-scan__bar"
          role="progressbar"
          :aria-valuenow="percent"
        >
          <div class="r-widget-scan__fill" :style="{ width: `${percent}%` }" />
        </div>
        <div class="r-widget-scan__stats">
          <span>
            {{
              t("home.widget-scan-scanned", {
                count: scanStats.scanned_roms ?? 0,
              })
            }}
          </span>
          <span>
            {{
              t("home.widget-scan-added", { count: scanStats.new_roms ?? 0 })
            }}
          </span>
        </div>
      </router-link>
    </template>
    <div v-else class="r-widget-scan__idle">
      <div class="r-widget-scan__head">
        <RIcon icon="mdi-check-circle-outline" size="14" />
        {{ t("home.widget-scan-idle") }}
      </div>
      <router-link class="r-widget-scan__link" :to="{ name: ROUTES.SCAN }">
        <RIcon icon="mdi-magnify-scan" size="12" />
        {{ t("home.widget-scan-start") }}
      </router-link>
      <router-link
        class="r-widget-scan__link"
        :to="{ name: ROUTES.LIBRARY_MANAGEMENT, query: { tab: 'health' } }"
      >
        <RIcon icon="mdi-heart-pulse" size="12" />
        {{ t("home.widget-scan-health") }}
      </router-link>
    </div>
  </WidgetCard>
</template>

<style scoped>
.r-widget-scan__body,
.r-widget-scan__idle {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  min-width: 0;
  color: inherit;
  text-decoration: none;
  border-radius: var(--r-radius-sm);
}

.r-widget-scan__head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: var(--r-font-weight-semibold);
  color: var(--r-color-fg);
}

html:not([data-input="pad"]) .r-widget-scan__body:hover .r-widget-scan__head,
.r-widget-scan__body:focus-visible .r-widget-scan__head {
  color: var(--r-color-brand-primary);
}

.r-widget-scan__spin {
  animation: r-widget-scan-spin 2s linear infinite;
}

@keyframes r-widget-scan-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .r-widget-scan__spin {
    animation: none;
  }
}

.r-widget-scan__bar {
  height: 6px;
  border-radius: 3px;
  background: var(--r-color-border);
  overflow: hidden;
}

.r-widget-scan__fill {
  height: 100%;
  background: var(--r-color-brand-primary);
  transition: width var(--r-motion-fast) var(--r-motion-ease-out);
}

.r-widget-scan__stats {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  font-size: 11px;
  color: var(--r-color-fg-muted);
  font-variant-numeric: tabular-nums;
}

.r-widget-scan__link {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  color: var(--r-color-fg-muted);
  text-decoration: none;
  border-radius: var(--r-radius-sm);
}

html:not([data-input="pad"]) .r-widget-scan__link:hover,
.r-widget-scan__link:focus-visible {
  color: var(--r-color-brand-primary);
}
</style>
