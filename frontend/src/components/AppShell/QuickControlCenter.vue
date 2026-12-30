<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import {
  HOME_LAYOUT_OPTIONS,
  resolveHomeLayout,
} from "@/components/Home/homeLayout";
import SettingsToggleRow from "@/components/Settings/SettingsToggleRow.vue";
import UiSoundSettings from "@/components/Settings/UiSoundSettings.vue";
import { useGameAccentPreference } from "@/composables/useGameAccent";
import { useReducedMotion } from "@/composables/useReducedMotion";
import { useUISettings } from "@/composables/useUISettings";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import useSoundtrackPlayer from "@/islands/music/store";
import { useStreamingStore } from "@/islands/streaming/store";
import { useStreamQuality } from "@/islands/streaming/streamQuality";
import { RButton, RDialog, RSlider } from "@/lib";
import { ROUTES } from "@/plugins/router";
import storeAuth from "@/stores/auth";
import storePlatforms from "@/stores/platforms";

defineOptions({ inheritAttrs: false });
const open = defineModel<boolean>({ required: true });
const { t } = useI18n();
const auth = storeAuth();
const platforms = storePlatforms();
const streaming = useStreamingStore();
const player = useSoundtrackPlayer();
const { theme, gamepadNavigation, achievementMode, themeMusic } =
  useUISettings();
const { enabled: reducedMotion } = useReducedMotion();
const gameAccentEnabled = useGameAccentPreference();
const savedLayout = useUserLocalStorage("settings.homeLayout", "");
const legacyCinema = useUserLocalStorage("settings.homeCinema", false);
const layout = computed(() =>
  resolveHomeLayout(savedLayout.value, legacyCinema.value),
);
const quality = useStreamQuality();
const canBrowse = computed(
  () =>
    auth.scopes.includes("roms.read") || auth.scopes.includes("roms.user.read"),
);
const canEditAccount = computed(() => auth.scopes.includes("me.write"));
const stations = computed(() => {
  if (!canBrowse.value || !streaming.isEnabled) return [];
  const seen = new Set<string>();
  return platforms.filledPlatforms.flatMap((platform) => {
    const slug = platform.slug.toLowerCase();
    if (seen.has(slug) || !streaming.containerForPlatform(slug)) return [];
    seen.add(slug);
    return [
      {
        slug,
        name: platform.display_name,
        availability: streaming.availabilityFor(slug),
      },
    ];
  });
});

const muteLabel = computed(() =>
  t(player.muted ? "rom.volume-unmute" : "rom.volume-mute"),
);
const volume = computed({
  get: () => Math.round(player.volume * 100),
  set: (value: number) => player.setVolume(value / 100),
});

onMounted(() => {
  if (canBrowse.value) void streaming.refreshAvailability();
});

const themes = ["auto", "light", "dark", "schedule"] as const;
const qualities = ["auto", "smooth", "sharp"] as const;
const modes = ["softcore", "hardcore"] as const;
</script>

<template>
  <RDialog v-model="open" :width="620" scroll-content>
    <template #header>{{ t("settings.quick-controls") }}</template>
    <template #content>
      <div class="r-quick">
        <section class="r-quick__section">
          <h3>{{ t("settings.theme") }}</h3>
          <div class="r-quick__choices">
            <RButton
              v-for="item in themes"
              :key="item"
              variant="text"
              :color="theme === item ? 'primary' : undefined"
              :aria-pressed="theme === item"
              :disabled="!canEditAccount"
              @click="theme = item"
            >
              {{ t(`settings.theme-${item}`) }}
            </RButton>
          </div>
          <SettingsToggleRow
            v-model="gameAccentEnabled"
            :title="t('settings.theme-game-accent')"
          />
          <h3>{{ t("settings.quick-home-layout") }}</h3>
          <div class="r-quick__choices">
            <RButton
              v-for="item in HOME_LAYOUT_OPTIONS"
              :key="item.id"
              :prepend-icon="item.icon"
              variant="text"
              :color="layout === item.id ? 'primary' : undefined"
              :aria-pressed="layout === item.id"
              @click="savedLayout = item.id"
            >
              {{ t(item.label) }}
            </RButton>
          </div>
          <SettingsToggleRow
            v-model="reducedMotion"
            :title="t('settings.reduced-motion')"
          />
        </section>

        <section class="r-quick__section">
          <h3>{{ t("rom.soundtrack-volume") }}</h3>
          <div class="r-quick__volume">
            <RButton
              :icon="player.muted ? 'mdi-volume-off' : 'mdi-volume-high'"
              variant="text"
              :aria-label="muteLabel"
              :aria-pressed="player.muted"
              @click="player.toggleMute()"
            />
            <RSlider
              v-model="volume"
              :min="0"
              :max="100"
              :step="1"
              color="primary"
              :aria-label="t('rom.soundtrack-volume')"
            />
            <span>{{ volume }}%</span>
          </div>
          <SettingsToggleRow
            v-model="themeMusic"
            :title="t('settings.theme-music')"
            :disabled="!canEditAccount"
          />
          <UiSoundSettings :disabled="!canEditAccount" />
        </section>

        <section class="r-quick__section">
          <SettingsToggleRow
            v-model="gamepadNavigation"
            :title="t('settings.quick-controller-navigation')"
            :disabled="!canEditAccount"
          />
          <RButton
            variant="text"
            prepend-icon="mdi-controller"
            :to="{ name: ROUTES.USER_INTERFACE }"
            @click="open = false"
          >
            {{ t("settings.controller-layout") }}
          </RButton>
        </section>

        <section v-if="canBrowse" class="r-quick__section">
          <h3>{{ t("settings.quick-stream-quality") }}</h3>
          <div class="r-quick__choices">
            <RButton
              v-for="item in qualities"
              :key="item"
              variant="text"
              :color="quality === item ? 'primary' : undefined"
              :aria-pressed="quality === item"
              @click="quality = item"
            >
              {{ t(`settings.quick-quality-${item}`) }}
            </RButton>
          </div>
          <p>{{ t("settings.quick-next-stream") }}</p>
          <h3>{{ t("settings.retroachievements") }}</h3>
          <div v-if="auth.user?.ra_login_stored" class="r-quick__choices">
            <RButton
              v-for="item in modes"
              :key="item"
              variant="text"
              :color="achievementMode === item ? 'primary' : undefined"
              :aria-pressed="achievementMode === item"
              :disabled="!canEditAccount"
              @click="achievementMode = item"
            >
              {{ t(`settings.quick-${item}`) }}
            </RButton>
          </div>
          <p v-else>{{ t("settings.ra-not-linked") }}</p>
        </section>

        <section v-if="canBrowse" class="r-quick__section">
          <h3>{{ t("settings.quick-stations") }}</h3>
          <p v-if="!streaming.configLoaded">
            {{ t("settings.quick-stations-unknown") }}
          </p>
          <p v-else-if="!streaming.isEnabled">
            {{ t("settings.streaming-disabled") }}
          </p>
          <p v-else-if="stations.length === 0">
            {{ t("settings.streaming-none") }}
          </p>
          <ul v-else class="r-quick__stations">
            <li v-for="station in stations" :key="station.slug">
              <span>{{ station.name }}</span>
              <span v-if="station.availability">
                {{
                  t("settings.quick-stations-free", {
                    free: station.availability.free,
                    total: station.availability.total,
                  })
                }}
              </span>
              <span v-else>{{ t("settings.quick-stations-unknown") }}</span>
            </li>
          </ul>
        </section>
      </div>
    </template>
    <template #footer>
      <RButton color="primary" @click="open = false">
        {{ t("common.close") }}
      </RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.r-quick {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--r-space-3);
}
.r-quick__section {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--r-space-2);
  min-width: 0;
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
}
.r-quick__section h3 {
  font-size: var(--r-font-size-sm);
  color: var(--r-color-fg-heading);
}
.r-quick__section p {
  font-size: var(--r-font-size-xs);
  color: var(--r-color-fg-muted);
}
.r-quick__choices {
  display: flex;
  flex-wrap: wrap;
  gap: var(--r-space-1);
}
.r-quick__choices :deep([aria-pressed="true"]) {
  background: var(--r-color-surface-hover);
}
.r-quick__volume {
  display: flex;
  align-items: center;
  gap: var(--r-space-2);
}
.r-quick__volume :deep(.r-slider) {
  flex: 1;
  min-width: 0;
}
.r-quick__volume span {
  font-size: var(--r-font-size-xs);
  font-variant-numeric: tabular-nums;
}
.r-quick__stations {
  list-style: none;
  padding: 0;
  margin: 0;
}
.r-quick__stations li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--r-space-2);
  padding-block: var(--r-space-1);
  border-bottom: 1px solid var(--r-color-border);
  font-size: var(--r-font-size-xs);
}
.r-quick__stations li span:last-child {
  color: var(--r-color-fg-muted);
  text-align: end;
}
html[data-bp~="xs"] .r-quick {
  grid-template-columns: minmax(0, 1fr);
}
</style>
