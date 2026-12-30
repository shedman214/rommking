<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useCanPlay } from "@/composables/useCanPlay";
import { useGameCompatibility } from "@/composables/useGameCompatibility";
import streamingApi from "@/islands/streaming/api";
import { RButton, RDialog, RIcon } from "@/lib";
import type { DetailedRom } from "@/stores/roms";

const props = defineProps<{ rom: DetailedRom }>();
const { t } = useI18n();
const open = ref(false);
const {
  state: compat,
  loading,
  refresh,
} = useGameCompatibility(() => props.rom.id);
const play = useCanPlay(() => props.rom);
const browser = computed(
  () =>
    play.canPlayEJS.value ||
    play.canPlayJsDos.value ||
    play.canPlayPico8.value ||
    play.canPlayEasyRpg.value ||
    play.canPlayParchment.value ||
    play.canPlayRuffle.value,
);

const review = computed(
  () =>
    !props.rom.has_file_on_disk ||
    (!browser.value && !play.canPlayStream.value) ||
    compat.value?.bios === "missing" ||
    compat.value?.last_launch?.ok === false ||
    compat.value?.achievements === "linked",
);

const reviewIcon = computed(() =>
  review.value ? "mdi-alert-circle-outline" : "mdi-clipboard-check-outline",
);

interface SlotAvailability {
  total: number;
  online: number;
  free: number;
}
const slots = ref<SlotAvailability | null>(null);
const checkingSlots = ref(false);
watch(
  [open, () => props.rom.id, play.canPlayStream],
  async ([visible, _id, canStream], _previous, onCleanup) => {
    slots.value = null;
    checkingSlots.value = visible && canStream;
    if (!visible || !canStream) return;
    let stale = false;
    onCleanup(() => (stale = true));
    try {
      const { data } = await streamingApi.fetchAvailability();
      if (!stale) {
        const slug = props.rom.platform_slug.toLowerCase();
        slots.value =
          data.find((row) => row.platform.toLowerCase() === slug) ?? null;
      }
    } catch {
      // A failed request must never be mistaken for a free station.
    } finally {
      if (!stale) checkingSlots.value = false;
    }
  },
);
watch(
  () => props.rom.id,
  () => (open.value = false),
);

function show() {
  refresh();
  open.value = true;
}

interface Check {
  key: string;
  label: string;
  value: string;
  tone: "success" | "warning" | "info";
  detail?: string | null;
}

function streamCheck(): Check {
  const base = { key: "stream", label: t("rom.play-option-stream") };
  if (!play.canPlayStream.value)
    return {
      ...base,
      value: t("rom.preflight-route-unavailable"),
      tone: "info",
    };
  if (!slots.value)
    return {
      ...base,
      value: t(
        checkingSlots.value
          ? "common.loading"
          : "settings.quick-stations-unknown",
      ),
      tone: "info",
    };
  if (slots.value.online === 0)
    return {
      ...base,
      value: t("rom.play-option-stream-offline"),
      tone: "warning",
      detail: t("rom.play-option-stream-offline-title"),
    };
  if (slots.value.free === 0)
    return {
      ...base,
      value: t("rom.play-option-stream-busy"),
      tone: "warning",
      detail: t("rom.play-option-stream-busy-title"),
    };
  return {
    ...base,
    value: t("rom.play-option-stream-free", {
      free: slots.value.free,
      total: slots.value.online,
    }),
    tone: "success",
  };
}

const unknown = computed(() =>
  t(loading.value ? "common.loading" : "rom.preflight-unavailable"),
);

const checks = computed<Check[]>(() => {
  const c = compat.value;
  const last = c?.last_launch;
  const format = play.browserFormatIssue.value;
  return [
    {
      key: "file",
      label: t("rom.file"),
      value: t(
        props.rom.has_file_on_disk
          ? "rom.preflight-file-present"
          : "rom.preflight-no-file",
      ),
      tone: props.rom.has_file_on_disk ? "success" : "warning",
    },
    {
      key: "browser",
      label: t("rom.play-option-browser"),
      value: browser.value
        ? t("rom.compat-browser")
        : format
          ? t("rom.preflight-format", { engine: format })
          : t("rom.preflight-route-unavailable"),
      tone: browser.value ? "success" : format ? "warning" : "info",
    },
    streamCheck(),
    {
      key: "bios",
      label: t("common.firmware"),
      value: !c
        ? unknown.value
        : t(
            c.bios === "missing"
              ? "rom.compat-needs-bios"
              : c.bios === "ok"
                ? "rom.preflight-bios-recorded"
                : "rom.preflight-bios-not-listed",
          ),
      tone: c?.bios === "missing" ? "warning" : "info",
      detail: c?.bios === "missing" ? t("rom.compat-needs-bios-hint") : null,
    },
    {
      key: "ra",
      label: t("rom.achievements"),
      value: !c
        ? unknown.value
        : t(
            c.achievements === "supported"
              ? "rom.preflight-ra-match"
              : c.achievements === "linked"
                ? "rom.compat-achievements-unconfirmed"
                : "rom.preflight-ra-none",
          ),
      tone:
        c?.achievements === "supported"
          ? "success"
          : c?.achievements === "linked"
            ? "warning"
            : "info",
      detail:
        c?.achievements === "linked"
          ? t("rom.compat-achievements-unconfirmed-hint")
          : null,
    },
    {
      key: "history",
      label: t("rom.preflight-history"),
      value: !c
        ? unknown.value
        : !last
          ? t("rom.preflight-no-history")
          : last.ok
            ? t("rom.preflight-launch-ok")
            : t("rom.compat-launch-failed-n", {
                n: last.failures_since_success,
              }),
      tone: !last ? "info" : last.ok ? "success" : "warning",
      detail: last?.ok === false ? last.detail : null,
    },
  ];
});
</script>

<template>
  <div class="r-preflight">
    <RButton
      size="default"
      variant="outlined"
      :color="review ? 'warning' : undefined"
      :prepend-icon="reviewIcon"
      aria-haspopup="dialog"
      data-test="readiness-open"
      @click="show"
    >
      {{ t(review ? "rom.preflight-review" : "rom.preflight-title") }}
    </RButton>
    <RDialog v-model="open" :width="480" scroll-content>
      <template #header>{{ t("rom.preflight-title") }}</template>
      <template #content>
        <p class="r-preflight__note">{{ t("rom.preflight-note") }}</p>
        <ul class="r-preflight__checks">
          <li v-for="check in checks" :key="check.key" :data-test="check.key">
            <RIcon
              :icon="
                check.tone === 'success'
                  ? 'mdi-check-circle-outline'
                  : check.tone === 'warning'
                    ? 'mdi-alert-circle-outline'
                    : 'mdi-information-outline'
              "
              :color="check.tone"
              size="20"
            />
            <div class="r-preflight__text">
              <span class="r-preflight__label">{{ check.label }}</span>
              <strong>{{ check.value }}</strong>
              <span v-if="check.detail" class="r-preflight__detail">
                {{ check.detail }}
              </span>
            </div>
          </li>
        </ul>
      </template>
      <template #footer>
        <RButton color="primary" @click="open = false">
          {{ t("common.close") }}
        </RButton>
      </template>
    </RDialog>
  </div>
</template>

<style scoped>
.r-preflight {
  display: flex;
  align-items: center;
}
.r-preflight__note {
  margin: 0 0 12px;
  color: var(--r-color-fg-secondary);
}
.r-preflight__checks {
  display: flex;
  flex-direction: column;
  list-style: none;
  padding: 0;
  margin: 0;
}
.r-preflight__checks li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid var(--r-color-border);
}
.r-preflight__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.r-preflight__label,
.r-preflight__detail {
  color: var(--r-color-fg-secondary);
  font-size: 12px;
}
html[data-bp~="xs"] .r-preflight {
  max-width: 100%;
}
</style>
