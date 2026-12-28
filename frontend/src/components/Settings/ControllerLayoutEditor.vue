<script setup lang="ts">
// ControllerLayoutEditor (rommking): the button grid for one saved layout
// (a platform's, or one game's), with Swap A/B and reset. Used by Settings ›
// Controller layout and the game page's Controller layout card.
import { useI18n } from "vue-i18n";
import {
  BUTTON_LABEL,
  LAYOUT_BUTTONS,
  type LayoutButton,
  useControllerLayouts,
} from "@/composables/useControllerLayouts";
import { RButton } from "@/lib";

const props = defineProps<{ layoutKey: string; resetLabel?: string }>();
const { t } = useI18n();
const layouts = useControllerLayouts();
const uid = `r-cl-${Math.random().toString(36).slice(2, 8)}`;

function onChange(btn: LayoutButton, e: Event) {
  layouts.setTarget(
    props.layoutKey,
    btn,
    (e.target as HTMLSelectElement).value as LayoutButton,
  );
}
</script>

<template>
  <div class="r-cl-edit">
    <div class="r-cl-edit__actions">
      <RButton
        size="small"
        variant="outlined"
        prepend-icon="mdi-swap-horizontal"
        @click="layouts.swapAB(layoutKey)"
      >
        {{ t("settings.controller-layout-swap-ab") }}
      </RButton>
      <RButton
        size="small"
        variant="text"
        prepend-icon="mdi-restore"
        :disabled="!layouts.has(layoutKey)"
        @click="layouts.reset(layoutKey)"
      >
        {{ resetLabel || t("settings.controller-layout-reset") }}
      </RButton>
    </div>
    <div class="r-cl-edit__grid">
      <label
        v-for="b in LAYOUT_BUTTONS"
        :key="b"
        :for="`${uid}-${b}`"
        class="r-cl-edit__row"
        :class="{
          'r-cl-edit__row--changed': layouts.target(layoutKey, b) !== b,
        }"
      >
        <span class="r-cl-edit__btn">{{ BUTTON_LABEL[b] }}</span>
        <span class="r-cl-edit__arrow" aria-hidden="true">→</span>
        <select
          :id="`${uid}-${b}`"
          :value="layouts.target(layoutKey, b)"
          :aria-label="
            t('settings.controller-layout-sends', { button: BUTTON_LABEL[b] })
          "
          @change="onChange(b, $event)"
        >
          <option v-for="o in LAYOUT_BUTTONS" :key="o" :value="o">
            {{ BUTTON_LABEL[o]
            }}{{
              o === b ? ` (${t("settings.controller-layout-default")})` : ""
            }}
          </option>
        </select>
      </label>
    </div>
  </div>
</template>

<style scoped>
.r-cl-edit__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.r-cl-edit__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 8px;
}
.r-cl-edit__row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--r-color-bg-elevated);
}
.r-cl-edit__row--changed {
  box-shadow: inset 0 0 0 1px var(--r-color-brand-primary);
}
.r-cl-edit__btn {
  min-width: 52px;
  font-weight: 700;
}
.r-cl-edit__arrow {
  color: var(--r-color-fg-secondary);
}
.r-cl-edit__row select {
  flex: 1;
  min-width: 0;
  min-height: 40px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--r-color-border);
  background: var(--r-color-surface);
  color: inherit;
  font: inherit;
}
html[data-bp~="xs"] .r-cl-edit__grid {
  grid-template-columns: 1fr;
}
</style>
