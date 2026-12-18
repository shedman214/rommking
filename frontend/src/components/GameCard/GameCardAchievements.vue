<script setup lang="ts">
// rommking: a thin RetroAchievements progress bar along the bottom of a game
// card, from the signed-in user's synced RA progression. Hidden for games the
// user hasn't earned anything in; gold when every achievement is unlocked.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import storeAuth from "@/stores/auth";
import type { SimpleRom } from "@/stores/roms";

const props = defineProps<{ rom: SimpleRom }>();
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
</script>

<template>
  <div
    v-if="progress"
    class="r-gc-ach"
    :class="{ 'r-gc-ach--done': progress.got >= progress.max }"
    role="img"
    :aria-label="t('rom.achievements-progress', { got: progress.got, max: progress.max })"
    :title="t('rom.achievements-progress', { got: progress.got, max: progress.max })"
  >
    <span :style="{ width: `${progress.pct}%` }" />
  </div>
</template>

<style scoped>
.r-gc-ach {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 4px;
  background: rgb(0 0 0 / 0.55);
  z-index: 2;
  pointer-events: none;
}
.r-gc-ach > span {
  display: block;
  height: 100%;
  background: var(--r-color-brand-primary);
}
.r-gc-ach--done > span {
  background: var(--r-color-overlay-gold, #e8b923);
}
</style>
