<script setup lang="ts">
// rommking: a thin RetroAchievements progress bar along the bottom of a game
// card, from the signed-in user's synced RA progression. Hidden for games the
// user hasn't earned anything in; gold when every achievement is unlocked.
// A game with a RetroAchievements set the user hasn't started shows a small
// trophy chip with the set's size instead, so achievement games stand out.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { RIcon } from "@/lib";
import storeAuth from "@/stores/auth";
import type { SimpleRom } from "@/stores/roms";

const props = defineProps<{ rom: SimpleRom; pip?: boolean }>();
const { t } = useI18n();
const auth = storeAuth();

const progress = computed(() => {
  const raId = props.rom.ra_id;
  if (!raId) return null;
  const game = auth.user?.ra_progression?.results?.find(
    (g) => g.rom_ra_id === raId,
  );
  const max = game?.max_possible ?? 0;
  const got = Math.max(game?.num_awarded ?? 0, game?.num_awarded_hardcore ?? 0);
  if (!game || !max || !got) return null;
  return { got, max, pct: Math.min(100, (got / max) * 100) };
});

// The set's size, or 0 when RomKing only knows the game id.
const setSize = computed(
  () => props.rom.merged_ra_metadata?.achievements?.length ?? 0,
);
const showChip = computed(() => !!props.rom.ra_id && !progress.value);
const chipLabel = computed(() =>
  setSize.value
    ? t("rom.achievements-available", { count: setSize.value })
    : t("rom.achievements-available-unknown"),
);
</script>

<template>
  <div
    v-if="progress"
    class="r-gc-ach"
    :class="{ 'r-gc-ach--done': progress.got >= progress.max }"
    role="img"
    :aria-label="
      t('rom.achievements-progress', { got: progress.got, max: progress.max })
    "
    :title="
      t('rom.achievements-progress', { got: progress.got, max: progress.max })
    "
  >
    <span :style="{ width: `${progress.pct}%` }" />
  </div>
  <div
    v-else-if="showChip"
    class="r-gc-ach-chip"
    :class="{ 'r-gc-ach-chip--pip': pip }"
    role="img"
    :aria-label="chipLabel"
    :title="chipLabel"
  >
    <RIcon icon="mdi-trophy" size="12" />
    <span v-if="setSize">{{ setSize }}</span>
  </div>
</template>

<style scoped>
.r-gc-ach {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 4px;
  background: color-mix(in srgb, black 55%, transparent);
  z-index: 2;
  pointer-events: none;
}
.r-gc-ach > span {
  display: block;
  height: 100%;
  background: var(--r-color-brand-primary);
}
.r-gc-ach-chip {
  position: absolute;
  right: 6px;
  bottom: 6px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: var(--r-font-weight-bold);
  line-height: 1.3;
  color: var(--r-color-overlay-gold);
  background: color-mix(in srgb, black 62%, transparent);
  pointer-events: none;
}
/* Clear of the box-art thumbnail that sits in the same corner. */
.r-gc-ach-chip--pip {
  right: 67px;
}
.r-gc-ach--done > span {
  background: var(--r-color-overlay-gold);
}
</style>
