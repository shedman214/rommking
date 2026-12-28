<script setup lang="ts">
// rommking: the sound played when you unlock an achievement while streaming.
// Four built-in sounds ("Retro" is the default), your own upload, or off; a
// random pick each time (off by default); its volume; and whether the game
// turns down while it plays.
import axios from "axios";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import SettingsToggleRow from "@/components/Settings/SettingsToggleRow.vue";
import {
  BUILTIN_SOUNDS,
  type BuiltinSound,
  DEFAULT_SOUND,
  forgetCustomSound,
  useAchievementSound,
} from "@/composables/useAchievementSound";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, RIcon, RSelect } from "@/lib";
import api from "@/services/api";
import storeAuth from "@/stores/auth";

const MAX_BYTES = 1024 * 1024;

const { t } = useI18n();
const auth = storeAuth();
const snackbar = useSnackbar();
const {
  achievementSound,
  achievementSoundRandom,
  achievementSoundVolume,
  achievementSoundDuck,
  achievementSoundCustom,
  playSound,
} = useAchievementSound();

const ICONS: Record<BuiltinSound, string> = {
  crystal: "mdi-diamond-stone",
  retro: "mdi-gamepad-variant",
  trophy: "mdi-trophy",
  pop: "mdi-party-popper",
};

interface Option {
  value: BuiltinSound | "custom" | "off";
  label: string;
  icon: string;
  preview: boolean;
}

const options = computed<Option[]>(() => [
  ...BUILTIN_SOUNDS.map((s) => ({
    value: s,
    label: t(`settings.achievement-sound-${s}`),
    icon: ICONS[s],
    preview: true,
  })),
  {
    value: "custom" as const,
    label: t("settings.achievement-sound-custom"),
    icon: "mdi-account-music",
    preview: achievementSoundCustom.value,
  },
  {
    value: "off" as const,
    label: t("settings.achievement-sound-off"),
    icon: "mdi-volume-off",
    preview: false,
  },
]);

const volumeItems = ["20", "40", "50", "70", "85", "100"].map((v) => ({
  title: `${v}%`,
  value: v,
}));

const isOff = computed(() => achievementSound.value === "off");

const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const removing = ref(false);

function choose(value: Option["value"]) {
  if (value === "custom" && !achievementSoundCustom.value) {
    fileInput.value?.click();
    return;
  }
  achievementSound.value = value;
}

function preview(value: Option["value"]) {
  if (value === "off") return;
  void playSound(value);
}

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  const userId = auth.user?.id;
  if (!file || !userId) return;
  if (file.size > MAX_BYTES) {
    snackbar.error(t("settings.achievement-sound-too-big"), {
      icon: "mdi-close-circle",
    });
    return;
  }
  uploading.value = true;
  try {
    const form = new FormData();
    form.append("sound", file);
    await api.put(`/users/${userId}/achievement-sound`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    forgetCustomSound();
    achievementSoundCustom.value = true;
    achievementSound.value = "custom";
    snackbar.success(t("settings.achievement-sound-uploaded"), {
      icon: "mdi-check-bold",
    });
    void playSound("custom");
  } catch (err) {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    snackbar.error(
      status === 413
        ? t("settings.achievement-sound-too-big")
        : status === 400
          ? t("settings.achievement-sound-wrong-type")
          : t("settings.achievement-sound-failed"),
      { icon: "mdi-close-circle" },
    );
  } finally {
    uploading.value = false;
  }
}

async function removeCustom() {
  const userId = auth.user?.id;
  if (!userId) return;
  removing.value = true;
  try {
    await api.delete(`/users/${userId}/achievement-sound`);
  } catch (err) {
    // Already gone counts as removed.
    if (!(axios.isAxiosError(err) && err.response?.status === 404)) {
      snackbar.error(t("settings.achievement-sound-failed"), {
        icon: "mdi-close-circle",
      });
      removing.value = false;
      return;
    }
  }
  forgetCustomSound();
  achievementSoundCustom.value = false;
  if (achievementSound.value === "custom")
    achievementSound.value = DEFAULT_SOUND;
  removing.value = false;
  snackbar.success(t("settings.achievement-sound-removed"), {
    icon: "mdi-check-bold",
  });
}
</script>

<template>
  <SettingsSection
    :title="t('settings.achievement-sound')"
    icon="mdi-music-note-eighth"
  >
    <p class="r-as__note">{{ t("settings.achievement-sound-desc") }}</p>
    <div
      class="r-as__grid"
      role="radiogroup"
      :aria-label="t('settings.achievement-sound')"
    >
      <div
        v-for="opt in options"
        :key="opt.value"
        class="r-as__option"
        :class="{
          'r-as__option--on':
            achievementSound === opt.value && !achievementSoundRandom,
        }"
      >
        <button
          type="button"
          role="radio"
          class="r-as__pick"
          :aria-checked="achievementSound === opt.value"
          :data-testid="`achievement-sound-${opt.value}`"
          @click="choose(opt.value)"
        >
          <RIcon :icon="opt.icon" size="18" class="r-as__icon" />
          <span class="r-as__text">
            <span class="r-as__label">{{ opt.label }}</span>
            <span v-if="opt.value === DEFAULT_SOUND" class="r-as__default">
              {{ t("settings.achievement-sound-default") }}
            </span>
          </span>
        </button>
        <RButton
          v-if="opt.preview"
          variant="text"
          size="small"
          icon="mdi-play"
          class="r-as__play"
          :aria-label="
            t('settings.achievement-sound-preview', { name: opt.label })
          "
          :data-testid="`achievement-sound-play-${opt.value}`"
          @click="preview(opt.value)"
        />
      </div>
    </div>
    <div class="r-as__rows">
      <SettingsToggleRow
        v-model="achievementSoundRandom"
        :title="t('settings.achievement-sound-random')"
        :description="t('settings.achievement-sound-random-desc')"
        :disabled="isOff"
      />
      <SettingsToggleRow
        v-model="achievementSoundDuck"
        :title="t('settings.achievement-sound-duck')"
        :description="t('settings.achievement-sound-duck-desc')"
        :disabled="isOff"
      />
    </div>
    <div class="r-as__field">
      <RSelect
        v-model="achievementSoundVolume"
        :items="volumeItems"
        prefix-label="stacked"
        hide-details
        :disabled="isOff"
      >
        <template #prefix-label>
          <RIcon icon="mdi-volume-high" size="14" />
          {{ t("settings.achievement-sound-volume") }}
        </template>
      </RSelect>
    </div>
    <div class="r-as__actions">
      <input
        ref="fileInput"
        type="file"
        accept="audio/mpeg,audio/ogg,audio/mp4,audio/x-m4a,audio/wav,.mp3,.ogg,.m4a,.wav"
        class="r-as__file"
        :aria-label="t('settings.achievement-sound-upload')"
        data-testid="achievement-sound-file"
        @change="onFile"
      />
      <RButton
        variant="flat"
        color="primary"
        prepend-icon="mdi-upload"
        :loading="uploading"
        @click="fileInput?.click()"
      >
        {{
          achievementSoundCustom
            ? t("settings.achievement-sound-replace")
            : t("settings.achievement-sound-upload")
        }}
      </RButton>
      <RButton
        v-if="achievementSoundCustom"
        variant="text"
        prepend-icon="mdi-delete-outline"
        :loading="removing"
        @click="removeCustom"
      >
        {{ t("settings.achievement-sound-remove") }}
      </RButton>
      <p class="r-as__hint">{{ t("settings.achievement-sound-hint") }}</p>
    </div>
  </SettingsSection>
</template>

<style scoped>
.r-as__note,
.r-as__hint {
  margin: 0;
  font-size: 12px;
  color: var(--r-color-fg-muted);
}
.r-as__note {
  padding: 14px 16px 0;
}
.r-as__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 12px 16px;
}
html[data-bp~="md-and-up"] .r-as__grid {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.r-as__option {
  display: flex;
  align-items: center;
  min-width: 0;
  border: 1px solid var(--r-color-border);
  border-radius: 10px;
  background: var(--r-color-surface);
}
.r-as__option--on {
  border-color: var(--r-color-brand-primary);
  box-shadow: inset 0 0 0 1px var(--r-color-brand-primary);
}
.r-as__pick {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 44px;
  padding: 8px 10px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.r-as__icon {
  flex: none;
  color: var(--r-color-fg-muted);
}
.r-as__option--on .r-as__icon {
  color: var(--r-color-brand-primary);
}
.r-as__text {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-width: 0;
}
.r-as__label {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.r-as__default {
  flex: none;
  padding: 1px 6px;
  border: 1px solid var(--r-color-border);
  border-radius: 999px;
  color: var(--r-color-fg-muted);
  font-size: 10px;
  font-weight: 700;
}
.r-as__play {
  flex: none;
  margin-right: 4px;
}
.r-as__rows {
  border-top: 1px solid var(--r-color-border);
}
.r-as__field {
  padding: 14px 16px;
}
.r-as__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-top: 1px solid var(--r-color-border);
}
.r-as__hint {
  flex-basis: 100%;
}
.r-as__file {
  display: none;
}
</style>
