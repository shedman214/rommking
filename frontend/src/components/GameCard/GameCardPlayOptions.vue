<script setup lang="ts">
// GameCardPlayOptions: the ways a game can be played, as small chips under
// the card's Play button: "Browser" (in-browser emulator), "Stream" (with free
// slots when the host status is known) and "Emulator" (the desktop app's
// native launch). Reuses the card's shared GameActions, so each chip opens
// exactly what Play would for that mode. Renders nothing when only one way
// exists and it's the obvious one (Play already covers it).
import { computed, inject, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { GAME_ACTIONS_KEY, type GameActions } from "@/composables/useGameActions";
import { useStreamingStore } from "@/islands/streaming/store";
import { RIcon } from "@/lib";
import type { SimpleRom } from "@/stores/roms";

const props = defineProps<{ rom: SimpleRom }>();

const { t } = useI18n();
const actions = inject<GameActions | null>(GAME_ACTIONS_KEY, null);
const streaming = useStreamingStore();

const slots = computed(() => streaming.availabilityFor(props.rom.platform_slug));

interface Option {
  id: "browser" | "stream" | "native";
  icon: string;
  label: string;
  title: string;
  disabled: boolean;
  run: () => void;
}

const options = computed<Option[]>(() => {
  if (!actions) return [];
  const out: Option[] = [];
  if (actions.canPlayInBrowser.value) {
    out.push({
      id: "browser",
      icon: "mdi-web",
      label: t("rom.play-option-browser"),
      title: t("rom.play-option-browser-title"),
      disabled: false,
      run: () => void actions.play("local"),
    });
  }
  if (actions.canPlayStream.value) {
    const s = slots.value;
    const offline = s !== null && s.online === 0;
    const busy = s !== null && !offline && s.free === 0;
    out.push({
      id: "stream",
      icon: offline ? "mdi-cast-off" : "mdi-cast",
      label: !s
        ? t("rom.play-option-stream")
        : offline
          ? t("rom.play-option-stream-offline")
          : busy
            ? t("rom.play-option-stream-busy")
            : t("rom.play-option-stream-free", { free: s.free, total: s.online }),
      title: offline
        ? t("rom.play-option-stream-offline-title")
        : busy
          ? t("rom.play-option-stream-busy-title")
          : (actions.streamActionLabel?.value ?? t("rom.play-option-stream")),
      disabled: offline || busy,
      run: () => void actions.play("stream"),
    });
  }
  if (actions.canPlayNative.value) {
    out.push({
      id: "native",
      icon: "mdi-gamepad-variant-outline",
      label: t("rom.play-option-native"),
      title: t("rom.play-option-native-title"),
      disabled: false,
      run: () => void actions.play("local"),
    });
  }
  return out;
});

onMounted(() => {
  if (actions?.canPlayStream.value) void streaming.refreshAvailability();
});

function onClick(e: MouseEvent, option: Option) {
  e.preventDefault();
  e.stopPropagation();
  if (!option.disabled) option.run();
}
</script>

<template>
  <div v-if="options.length" class="r-gc-opts" @click.stop>
    <button
      v-for="o in options"
      :key="o.id"
      type="button"
      class="r-gc-opts__chip"
      :class="[`r-gc-opts__chip--${o.id}`, { 'r-gc-opts__chip--off': o.disabled }]"
      :title="o.title"
      :aria-label="o.title"
      :aria-disabled="o.disabled"
      @click="onClick($event, o)"
    >
      <RIcon :icon="o.icon" size="13" />
      <span>{{ o.label }}</span>
    </button>
  </div>
</template>

<style scoped>
.r-gc-opts {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
  margin-top: 8px;
  max-width: 100%;
  padding: 0 6px;
}
.r-gc-opts__chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 0.28);
  background: rgb(0 0 0 / 0.55);
  color: #fff;
  font: 600 11px/1.2 system-ui, sans-serif;
  cursor: pointer;
  white-space: nowrap;
  backdrop-filter: blur(4px);
}
.r-gc-opts__chip:hover {
  background: rgb(0 0 0 / 0.75);
}
.r-gc-opts__chip--browser {
  border-color: rgb(46 170 90 / 0.8);
}
.r-gc-opts__chip--stream {
  border-color: rgb(110 120 255 / 0.85);
}
.r-gc-opts__chip--off {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
