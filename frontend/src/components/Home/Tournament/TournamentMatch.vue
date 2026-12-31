<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RButton, RIcon, RTextField } from "@/lib";
import { type Match, validScores } from "./tournament";

defineOptions({ inheritAttrs: false });

const props = defineProps<{ match: Match }>();
const emit = defineEmits<{ result: [scores: [number, number]] }>();
const { t } = useI18n();
const first = ref<string | number | null>(null);
const second = ref<string | number | null>(null);

const scores = computed<[number, number] | null>(() => {
  const values = [first.value, second.value];
  if (values.some((value) => value === null || String(value).trim() === "")) {
    return null;
  }
  return [Number(first.value), Number(second.value)];
});

const canSave = computed(
  () =>
    props.match.ready &&
    !props.match.resolved &&
    !!scores.value &&
    validScores(scores.value),
);

function save() {
  if (canSave.value && scores.value) {
    emit("result", scores.value);
    first.value = null;
    second.value = null;
  }
}
</script>

<template>
  <div class="tournament-match">
    <div
      v-for="(player, index) in match.players"
      :key="index"
      class="tournament-match__player"
      :class="{
        'tournament-match__player--winner': player && player === match.winner,
      }"
    >
      <span>{{
        player ||
        t(match.resolved ? "home.tournament-bye" : "home.tournament-waiting")
      }}</span>
      <RIcon
        v-if="player && player === match.winner"
        icon="mdi-trophy-outline"
        size="16"
        aria-hidden="true"
      />
      <strong v-if="match.scores">{{ match.scores[index] }}</strong>
    </div>
    <div v-if="match.ready && !match.resolved" class="tournament-match__inputs">
      <RTextField
        v-model="first"
        :label="t('home.tournament-score', { name: match.players[0] })"
        type="number"
        inputmode="numeric"
        min="0"
        step="1"
        prefix-label="stacked"
        hide-details
      />
      <RTextField
        v-model="second"
        :label="t('home.tournament-score', { name: match.players[1] })"
        type="number"
        inputmode="numeric"
        min="0"
        step="1"
        prefix-label="stacked"
        hide-details
      />
      <p v-if="scores && !canSave" class="tournament-match__hint" role="status">
        {{ t("home.tournament-score-invalid") }}
      </p>
      <RButton :disabled="!canSave" @click="save">
        {{ t("common.save") }}
      </RButton>
    </div>
  </div>
</template>

<style scoped>
.tournament-match {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: var(--r-radius-md);
  border: 1px solid var(--r-color-border);
  background: var(--r-color-bg-elevated);
}
.tournament-match__player {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: space-between;
  overflow-wrap: anywhere;
  color: var(--r-color-fg-muted);
}
.tournament-match__player--winner {
  color: var(--r-color-brand-primary);
  font-weight: var(--r-font-weight-semibold);
}
.tournament-match__inputs {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tournament-match__hint {
  color: var(--r-color-fg-muted);
  font-size: 12px;
  margin: 0;
}
</style>
