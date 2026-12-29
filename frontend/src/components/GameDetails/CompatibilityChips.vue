<script setup lang="ts">
// rommking: Compatibility Center chips on the game page.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { CompatibilitySchema } from "@/__generated__";
import { useCanPlay } from "@/composables/useCanPlay";
import { useFetchState } from "@/composables/useFetchState";
import { RChip } from "@/lib";
import api from "@/services/api";
import type { DetailedRom } from "@/stores/roms";

const props = defineProps<{ rom: DetailedRom }>();
const { t } = useI18n();

const { state: compat } = useFetchState<CompatibilitySchema | null>(
  () =>
    api
      .get<CompatibilitySchema>(`/roms/${props.rom.id}/compatibility`)
      .then(({ data }) => data),
  null,
);

const {
  canPlayEJS,
  canPlayJsDos,
  canPlayPico8,
  canPlayEasyRpg,
  canPlayParchment,
  canPlayRuffle,
  canReachStream,
} = useCanPlay(() => props.rom);
const inBrowser = computed(
  () =>
    canPlayEJS.value ||
    canPlayJsDos.value ||
    canPlayPico8.value ||
    canPlayEasyRpg.value ||
    canPlayParchment.value ||
    canPlayRuffle.value,
);

interface Chip {
  key: string;
  icon: string;
  color: string;
  text: string;
  title?: string | undefined;
}

const chips = computed<Chip[]>(() => {
  const c = compat.value;
  const out: Chip[] = [];
  const last = c?.last_launch;
  if (last && !last.ok) {
    out.push({
      key: "failed",
      icon: "mdi-alert-circle-outline",
      color: "danger",
      text:
        last.failures_since_success > 1
          ? t("rom.compat-launch-failed-n", {
              n: last.failures_since_success,
            })
          : t("rom.compat-launch-failed"),
      title: last.detail ?? undefined,
    });
  } else if (last?.ok) {
    out.push({
      key: "verified",
      icon: "mdi-check-decagram-outline",
      color: "success",
      text: t("rom.compat-verified"),
    });
  }
  if (c?.bios === "missing") {
    out.push({
      key: "bios",
      icon: "mdi-chip",
      color: "warning",
      text: t("rom.compat-needs-bios"),
      title: t("rom.compat-needs-bios-hint"),
    });
  }
  if (c?.achievements === "supported") {
    out.push({
      key: "ra",
      icon: "mdi-trophy-outline",
      color: "success",
      text: t("rom.compat-achievements"),
    });
  } else if (c?.achievements === "linked") {
    out.push({
      key: "ra",
      icon: "mdi-trophy-outline",
      color: "info",
      text: t("rom.compat-achievements-unconfirmed"),
      title: t("rom.compat-achievements-unconfirmed-hint"),
    });
  }
  if (canReachStream.value) {
    out.push({
      key: "stream",
      icon: "mdi-cast",
      color: "primary",
      text: t("rom.compat-streams"),
    });
  }
  if (inBrowser.value) {
    out.push({
      key: "browser",
      icon: "mdi-web",
      color: "primary",
      text: t("rom.compat-browser"),
    });
  }
  return out;
});

defineExpose({ chips });
</script>

<template>
  <div v-if="chips.length" class="r-compat">
    <RChip
      v-for="chip in chips"
      :key="chip.key"
      size="small"
      :color="chip.color"
      :prepend-icon="chip.icon"
      :title="chip.title"
    >
      {{ chip.text }}
    </RChip>
  </div>
</template>

<style scoped>
.r-compat {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
