<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import GameCover from "@/components/shared/GameCover.vue";
import { useGameActions } from "@/composables/useGameActions";
import { RButton } from "@/lib";
import { ROUTES } from "@/plugins/router";
import type { SimpleRom } from "@/stores/roms";

const props = defineProps<{ rom: SimpleRom }>();
const { t } = useI18n();
const actions = useGameActions(() => props.rom);
const title = computed(
  () => props.rom.name || props.rom.fs_name_no_ext || props.rom.fs_name,
);
const canLaunch = computed(() => Boolean(actions.playPath()));
const resume = computed(
  () =>
    Boolean(props.rom.rom_user?.last_played) && actions.canResumePlaying.value,
);

function launch() {
  if (!canLaunch.value) return;
  if (resume.value) void actions.resumePlaying();
  else void actions.play();
}
</script>

<template>
  <section class="r-home-tv" data-test="home-tv-spotlight">
    <GameCover
      :rom="rom"
      :title="title"
      :identified="rom.is_identified"
      force-style="cover_path"
      class="r-home-tv__cover"
    />
    <div class="r-home-tv__copy">
      <p class="r-home-tv__platform">
        {{ rom.platform_custom_name || rom.platform_display_name }}
      </p>
      <h2>{{ title }}</h2>
      <div class="r-home-tv__actions">
        <RButton
          v-if="canLaunch"
          size="large"
          color="primary"
          prepend-icon="mdi-play"
          :data-focus-key="`tv-play-${rom.id}`"
          data-test="tv-launch"
          @click="launch"
        >
          {{ t(resume ? "play.resume" : "play.play") }}
        </RButton>
        <RButton
          size="large"
          variant="outlined"
          :to="{ name: ROUTES.ROM, params: { rom: rom.id } }"
          :data-focus-key="`tv-details-${rom.id}`"
          data-test="tv-details"
        >
          {{ t("common.details") }}
        </RButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.r-home-tv {
  display: grid;
  grid-template-columns: minmax(0, 180px) minmax(0, 1fr);
  align-items: center;
  gap: var(--r-space-6);
  padding: var(--r-space-6);
  margin: 0 var(--r-row-pad) var(--r-space-4);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
}

.r-home-tv__cover {
  max-height: 280px;
}

.r-home-tv__copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--r-space-3);
}

.r-home-tv__platform {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: var(--r-font-size-md);
  overflow-wrap: anywhere;
}

.r-home-tv h2 {
  margin: 0;
  color: var(--r-color-fg);
  font-size: clamp(var(--r-font-size-xl), 3vw, 3rem);
  overflow-wrap: anywhere;
}

.r-home-tv__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--r-space-3);
}

html[data-bp~="xs"] .r-home-tv {
  grid-template-columns: minmax(0, 1fr);
  gap: var(--r-space-3);
  padding: var(--r-space-3);
  align-items: start;
}

html[data-bp~="xs"] .r-home-tv__cover {
  max-width: 112px;
  max-height: 168px;
}

html[data-bp~="xs"] .r-home-tv__actions {
  width: 100%;
}

html[data-bp~="xs"] .r-home-tv__actions > * {
  max-width: 100%;
}
</style>
