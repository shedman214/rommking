<script setup lang="ts">
// GameControllerLayout (rommking): the game page's button layout for this one
// game when it is streamed through RetroArch. Says which layout is in use
// (this game's, the player's platform layout, or the standard buttons) and
// opens the same editor as Settings › Controller layout, saved under
// "rom:<id>" so the streaming backend picks it before the platform's.
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ControllerLayoutEditor from "@/components/Settings/ControllerLayoutEditor.vue";
import {
  BUTTON_LABEL,
  LAYOUT_BUTTONS,
  gameLayoutKey,
  useControllerLayouts,
} from "@/composables/useControllerLayouts";
import { useStreamingStore } from "@/islands/streaming/store";
import { RButton, RIcon } from "@/lib";

const props = defineProps<{
  romId: number;
  platformSlug: string;
  platformName: string;
}>();
const { t } = useI18n();
const layouts = useControllerLayouts();
const streaming = useStreamingStore();

// Layouts only reach RetroArch streams.
const supported = computed(
  () =>
    streaming.containerForPlatform(props.platformSlug)?.emulator ===
    "retroarch",
);
const key = computed(() => gameLayoutKey(props.romId));
const open = ref(false);

const state = computed<"game" | "platform" | "standard">(() => {
  if (layouts.has(key.value)) return "game";
  if (layouts.has(props.platformSlug)) return "platform";
  return "standard";
});

// "A → B, B → A" for the layout in use, so the card says what changes.
const summary = computed(() => {
  const from =
    state.value === "game"
      ? key.value
      : state.value === "platform"
        ? props.platformSlug
        : null;
  if (!from) return "";
  return LAYOUT_BUTTONS.filter((b) => layouts.target(from, b) !== b)
    .map((b) => `${BUTTON_LABEL[b]} → ${BUTTON_LABEL[layouts.target(from, b)]}`)
    .join(", ");
});

function toggle() {
  // Start from the platform layout, so changing one button keeps the rest.
  if (!open.value) layouts.seed(key.value, props.platformSlug);
  open.value = !open.value;
}
</script>

<template>
  <div v-if="supported" class="r-game-layout">
    <h4 class="r-game-layout__heading">
      <RIcon icon="mdi-gamepad-variant-outline" size="14" />
      {{ t("play.controller-layout") }}
    </h4>
    <div class="r-game-layout__row">
      <p class="r-game-layout__status">
        <span>{{
          state === "game"
            ? t("play.controller-layout-game")
            : state === "platform"
              ? t("play.controller-layout-platform", {
                  platform: platformName,
                })
              : t("play.controller-layout-standard")
        }}</span>
        <span v-if="summary" class="r-game-layout__summary">{{ summary }}</span>
      </p>
      <RButton
        size="small"
        variant="outlined"
        :prepend-icon="open ? 'mdi-check' : 'mdi-pencil-outline'"
        :aria-expanded="open"
        @click="toggle"
      >
        {{
          open
            ? t("play.controller-layout-done")
            : t("play.controller-layout-edit")
        }}
      </RButton>
    </div>
    <template v-if="open">
      <ControllerLayoutEditor
        :layout-key="key"
        :reset-label="
          t('play.controller-layout-reset', { platform: platformName })
        "
      />
      <p class="r-game-layout__note">{{ t("play.controller-layout-note") }}</p>
    </template>
  </div>
</template>

<style scoped>
.r-game-layout {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.r-game-layout__heading {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: var(--r-font-weight-bold);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--r-color-fg-faint);
}
.r-game-layout__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.r-game-layout__status {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  font-size: 14px;
}
.r-game-layout__summary {
  color: var(--r-color-fg-secondary);
  font-size: 13px;
}
.r-game-layout__note {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 12px;
}
</style>
