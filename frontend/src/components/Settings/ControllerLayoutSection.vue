<script setup lang="ts">
// ControllerLayoutSection (rommking): your own button layout for streamed
// RetroArch games, per platform. Each button can send a different button to
// the game (e.g. swap A and B). Saved with your account settings; RomM sends
// it when a stream starts and the streaming slot applies it for that session
// only. A game's own hand-made layout on the server still wins.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import { useUISettings } from "@/composables/useUISettings";
import { RButton } from "@/lib";
import storePlatforms from "@/stores/platforms";

const { t } = useI18n();
const { controllerRemaps } = useUISettings();
const platforms = storePlatforms();

const BUTTONS = ["a", "b", "x", "y", "l", "r", "l2", "r2", "start", "select"] as const;
type Button = (typeof BUTTONS)[number];
const LABEL: Record<Button, string> = {
  a: "A", b: "B", x: "X", y: "Y", l: "L", r: "R", l2: "L2", r2: "R2", start: "Start", select: "Select",
};

type Layouts = Record<string, Partial<Record<Button, Button>>>;
function read(): Layouts {
  try {
    const v = JSON.parse(String(controllerRemaps.value || "{}"));
    return v && typeof v === "object" ? (v as Layouts) : {};
  } catch {
    return {};
  }
}
function write(layouts: Layouts) {
  // Drop empty layouts so the setting stays small.
  for (const k of Object.keys(layouts)) if (!Object.keys(layouts[k] ?? {}).length) delete layouts[k];
  controllerRemaps.value = JSON.stringify(layouts);
}

const options = computed(() =>
  [...platforms.allPlatforms]
    .filter((p) => p.rom_count > 0)
    .sort((a, b) => (a.display_name || a.name).localeCompare(b.display_name || b.name)),
);
const platform = ref<string>("");
watch(
  options,
  (list) => {
    if (!platform.value && list.length) platform.value = list[0]!.slug;
  },
  { immediate: true },
);

const current = computed<Partial<Record<Button, Button>>>(() => read()[platform.value] ?? {});
const customised = computed(() => Object.keys(read()).filter((k) => !k.startsWith("rom:")));

function target(btn: Button): Button {
  return current.value[btn] ?? btn;
}
function setTarget(btn: Button, value: string) {
  const layouts = read();
  const layout = { ...(layouts[platform.value] ?? {}) };
  if (value === btn) delete layout[btn];
  else layout[btn] = value as Button;
  layouts[platform.value] = layout;
  write(layouts);
}
function swapAB() {
  const layouts = read();
  layouts[platform.value] = { ...(layouts[platform.value] ?? {}), a: "b", b: "a" };
  write(layouts);
}
function reset() {
  const layouts = read();
  delete layouts[platform.value];
  write(layouts);
}
const platformName = (slug: string) =>
  platforms.allPlatforms.find((p) => p.slug === slug)?.display_name ?? slug;
</script>

<template>
  <SettingsSection :title="t('settings.controller-layout')" icon="mdi-gamepad-variant-outline">
    <p class="r-cl-lay__intro">{{ t("settings.controller-layout-intro") }}</p>
    <div class="r-cl-lay__top">
      <label class="r-cl-lay__field">
        <span>{{ t("settings.controller-layout-platform") }}</span>
        <select v-model="platform">
          <option v-for="p in options" :key="p.slug" :value="p.slug">
            {{ p.display_name || p.name }}{{ customised.includes(p.slug) ? " ●" : "" }}
          </option>
        </select>
      </label>
      <div class="r-cl-lay__actions">
        <RButton size="small" variant="outlined" prepend-icon="mdi-swap-horizontal" @click="swapAB">
          {{ t("settings.controller-layout-swap-ab") }}
        </RButton>
        <RButton size="small" variant="text" prepend-icon="mdi-restore" :disabled="!Object.keys(current).length" @click="reset">
          {{ t("settings.controller-layout-reset") }}
        </RButton>
      </div>
    </div>
    <div class="r-cl-lay__grid">
      <label v-for="b in BUTTONS" :key="b" class="r-cl-lay__row" :class="{ 'r-cl-lay__row--changed': target(b) !== b }">
        <span class="r-cl-lay__btn">{{ LABEL[b] }}</span>
        <span class="r-cl-lay__arrow" aria-hidden="true">→</span>
        <select
          :value="target(b)"
          :aria-label="t('settings.controller-layout-sends', { button: LABEL[b] })"
          @change="setTarget(b, ($event.target as HTMLSelectElement).value)"
        >
          <option v-for="o in BUTTONS" :key="o" :value="o">{{ LABEL[o] }}{{ o === b ? ` (${t("settings.controller-layout-default")})` : "" }}</option>
        </select>
      </label>
    </div>
    <p v-if="customised.length" class="r-cl-lay__note">
      {{ t("settings.controller-layout-custom", { list: customised.map(platformName).join(", ") }) }}
    </p>
  </SettingsSection>
</template>

<style scoped>
.r-cl-lay__intro,
.r-cl-lay__note {
  margin: 0 0 12px;
  color: var(--r-color-fg-secondary);
  font-size: 13px;
}
.r-cl-lay__top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px 16px;
  margin-bottom: 12px;
}
.r-cl-lay__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 240px;
  min-width: 0;
}
.r-cl-lay__field span {
  font-size: 13px;
  color: var(--r-color-fg-secondary);
}
.r-cl-lay__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.r-cl-lay__top select,
.r-cl-lay__row select {
  min-height: 40px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--r-color-border, rgb(255 255 255 / 0.2));
  background: var(--r-color-surface, rgb(255 255 255 / 0.04));
  color: inherit;
  font: inherit;
}
.r-cl-lay__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}
.r-cl-lay__row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--r-color-bg-elevated, rgb(255 255 255 / 0.04));
}
.r-cl-lay__row--changed {
  box-shadow: inset 0 0 0 1px var(--r-color-brand-primary);
}
.r-cl-lay__btn {
  min-width: 52px;
  font-weight: 700;
}
.r-cl-lay__arrow {
  color: var(--r-color-fg-secondary);
}
.r-cl-lay__row select {
  flex: 1;
  min-width: 0;
}
html[data-bp~="xs"] .r-cl-lay__grid {
  grid-template-columns: 1fr;
}
</style>
