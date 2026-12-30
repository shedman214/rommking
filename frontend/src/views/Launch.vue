<script setup lang="ts">
// rommking: /launch/:rom starts a game in one step, for bookmarks, home
// screen shortcuts, QR codes and NFC tags. It opens whatever the Play button
// would, replacing itself so Back leaves the player instead of relaunching.
import { nextTick, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { useGameActions } from "@/composables/useGameActions";
import { useStreamingStore } from "@/islands/streaming/store";
import { RButton, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/routeNames";
import romApi from "@/services/api/rom";
import type { SimpleRom } from "@/stores/roms";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const streaming = useStreamingStore();
const rom = ref<SimpleRom | null>(null);
const missing = ref(false);
const actions = useGameActions(() => rom.value);

onMounted(async () => {
  const id = Number(route.params.rom);
  if (!Number.isSafeInteger(id) || id < 1) {
    missing.value = true;
    return;
  }
  try {
    const [{ data }] = await Promise.all([
      romApi.getRom({ romId: id }),
      // The stream route needs the container list, which may not be loaded
      // yet on a cold start from a tag.
      streaming.fetchConfig().catch(() => undefined),
    ]);
    rom.value = data;
  } catch {
    missing.value = true;
    return;
  }
  await nextTick();
  const target = actions.playPath("auto");
  await router.replace(target ?? { name: ROUTES.ROM, params: { rom: id } });
});
</script>

<template>
  <div class="r-launch" role="status" aria-live="polite">
    <template v-if="missing">
      <RIcon icon="mdi-gamepad-variant-outline" size="48" />
      <p>{{ t("rom.launch-not-found") }}</p>
      <RButton variant="outlined" :to="{ name: ROUTES.HOME }">
        {{ t("rom.launch-go-home") }}
      </RButton>
    </template>
    <template v-else>
      <RIcon
        icon="mdi-rocket-launch-outline"
        size="48"
        class="r-launch__icon"
      />
      <p>
        {{
          t("rom.launch-starting", {
            name: rom?.name ?? rom?.fs_name_no_ext ?? "",
          })
        }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.r-launch {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--r-space-3);
  padding: var(--r-space-4);
  text-align: center;
  color: var(--r-color-fg);
}
.r-launch p {
  margin: 0;
  font-size: var(--r-font-size-md);
}
.r-launch__icon {
  color: var(--r-color-brand-primary);
}
@media (prefers-reduced-motion: no-preference) {
  .r-launch__icon {
    animation: r-launch-pulse 1.2s ease-in-out infinite;
  }
}
@keyframes r-launch-pulse {
  50% {
    opacity: 0.45;
  }
}
</style>
