<script setup lang="ts">
// rommking: under a cheat, say what it does and how to turn it on, with the
// buttons drawn as controller keys.
import { useI18n } from "vue-i18n";
import { RIcon } from "@/lib";
import type { CheatHelp } from "./cheatHelp";

defineProps<{ help: CheatHelp }>();
const { t } = useI18n();
</script>

<template>
  <div class="r-cheat-help" data-test="cheat-help">
    <p v-if="help.what" class="r-cheat-help__line">
      <RIcon icon="mdi-information-outline" size="16" />
      <span>
        <b>{{ t("rom.cheat-what") }}:</b> {{ help.what }}
        <em v-if="help.guessed" class="r-cheat-help__guess">{{
          t("rom.cheat-guessed")
        }}</em>
      </span>
    </p>
    <p class="r-cheat-help__line">
      <RIcon icon="mdi-gamepad-variant-outline" size="16" />
      <span>
        <b>{{ t("rom.cheat-how") }}:</b> {{ t("rom.cheat-how-menu") }}
        <template v-if="help.combos.length">
          {{
            help.press === "hold"
              ? t("rom.cheat-how-hold")
              : t("rom.cheat-how-press")
          }}
          <span class="r-cheat-help__combos">
            <template v-for="(combo, i) in help.combos" :key="i">
              <span
                v-if="i > 0"
                class="r-cheat-help__then"
                :aria-label="t('rom.cheat-how-then')"
                >›</span
              >
              <span class="r-cheat-help__combo">
                <template v-for="(button, j) in combo" :key="button.id">
                  <span v-if="j > 0" aria-hidden="true">+</span>
                  <kbd
                    class="r-cheat-help__key"
                    :class="`r-cheat-help__key--${button.kind}`"
                    :title="button.name"
                    :aria-label="button.name"
                    >{{ button.label }}</kbd
                  >
                </template>
              </span>
            </template>
          </span>
        </template>
        <template v-else>{{ t("rom.cheat-how-always") }}</template>
      </span>
    </p>
    <p v-if="help.valueHint" class="r-cheat-help__line">
      <RIcon icon="mdi-numeric" size="16" />
      <span>
        <b>{{ t("rom.cheat-how-value") }}:</b>
        <code v-if="help.valueDigits" class="r-cheat-help__digits"
          >{{ help.valueDigits.before }}<mark>{{ help.valueDigits.value }}</mark
          >{{ help.valueDigits.after }}</code
        >
        {{ help.valueHint }}
      </span>
    </p>
    <p v-if="help.tip" class="r-cheat-help__line">
      <RIcon icon="mdi-lightbulb-outline" size="16" />
      <span
        ><b>{{ t("rom.cheat-tip") }}:</b> {{ help.tip }}</span
      >
    </p>
    <p v-if="help.caution" class="r-cheat-help__line r-cheat-help__caution">
      <RIcon icon="mdi-alert-outline" size="16" />
      <span>{{ help.caution }}</span>
    </p>
  </div>
</template>

<style scoped>
.r-cheat-help {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-1);
  margin-top: var(--r-space-1);
  font-size: var(--r-font-size-sm);
  color: var(--r-color-fg-secondary);
}
.r-cheat-help__line {
  display: flex;
  align-items: flex-start;
  gap: var(--r-space-2);
  margin: 0;
  line-height: 1.45;
}
.r-cheat-help__line > :first-child {
  flex: none;
  margin-top: 2px;
}
.r-cheat-help__line b {
  color: var(--r-color-fg);
  font-weight: 600;
}
.r-cheat-help__guess {
  margin-left: var(--r-space-1);
  font-size: 0.85em;
  opacity: 0.75;
}
.r-cheat-help__combos,
.r-cheat-help__combo {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--r-space-1);
  vertical-align: middle;
}
.r-cheat-help__then {
  margin: 0 2px;
  font-weight: 700;
  opacity: 0.7;
}
.r-cheat-help__key {
  display: inline-grid;
  place-items: center;
  min-width: 26px;
  height: 26px;
  padding: 0 6px;
  border: 1px solid var(--r-color-border);
  border-bottom-width: 2px;
  border-radius: var(--r-radius-md);
  background: var(--r-color-bg-elevated);
  color: var(--r-color-fg);
  font-family: inherit;
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1;
}
.r-cheat-help__key--face {
  border-radius: 999px;
}
.r-cheat-help__key--system {
  font-size: 0.75rem;
  border-radius: 999px;
  padding: 0 10px;
}
.r-cheat-help__digits {
  margin: 0 var(--r-space-1);
  font-family: var(--r-font-family-mono, monospace);
  color: var(--r-color-fg);
}
.r-cheat-help__digits mark {
  padding: 0 2px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--r-color-brand-primary) 35%, transparent);
  color: inherit;
}
.r-cheat-help__caution {
  color: var(--r-color-status-base-warning);
}
</style>
