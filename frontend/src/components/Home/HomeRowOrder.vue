<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RButton, RDialog, RIcon } from "@/lib";
import { moveHomeRow, orderHomeRows, type HomeRow } from "./homeRowOrder";

const props = defineProps<{
  rows: readonly HomeRow[];
  modelValue: string[];
}>();
const emit = defineEmits<{ "update:modelValue": [string[]] }>();
const { t } = useI18n();
const open = ref(false);
const order = computed(() => orderHomeRows(props.modelValue, props.rows));
const dragging = ref<number | null>(null);

function move(from: number, to: number) {
  if (from === to || to < 0 || to >= order.value.length) return;
  const ids = moveHomeRow(order.value, from, to);
  // Keep preferences for previews that are temporarily unavailable.
  const previous = Array.isArray(props.modelValue) ? props.modelValue : [];
  const available = new Set(ids);
  emit("update:modelValue", [
    ...ids,
    ...previous.filter((id) => !available.has(id)),
  ]);
}

function startDrag(event: DragEvent, index: number) {
  dragging.value = index;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(index));
  }
}

function drop(index: number) {
  if (dragging.value !== null) move(dragging.value, index);
  dragging.value = null;
}
</script>

<template>
  <div class="r-home-row-order">
    <slot />
    <RButton prepend-icon="mdi-sort" variant="text" @click="open = true">
      {{ t("home.row-order") }}
    </RButton>
    <RDialog v-model="open" width="480" scroll-content>
      <template #header>{{ t("home.row-order") }}</template>
      <template #content>
        <div v-if="$slots.options" class="r-home-row-order__options">
          <slot name="options" />
        </div>
        <ul class="r-home-row-order__list">
          <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -- Drag is optional; each row has keyboard and touch buttons. -->
          <li
            v-for="(row, index) in order"
            :key="row.id"
            class="r-home-row-order__item"
            draggable="true"
            @dragstart="startDrag($event, index)"
            @dragover.prevent
            @drop.prevent="drop(index)"
            @dragend="dragging = null"
          >
            <RIcon icon="mdi-drag-vertical" size="18" />
            <span class="r-home-row-order__label">{{ row.label }}</span>
            <RButton
              icon="mdi-chevron-up"
              variant="text"
              :disabled="index === 0"
              :aria-label="t('home.row-move-up', { row: row.label })"
              @click="move(index, index - 1)"
            />
            <RButton
              icon="mdi-chevron-down"
              variant="text"
              :disabled="index === order.length - 1"
              :aria-label="t('home.row-move-down', { row: row.label })"
              @click="move(index, index + 1)"
            />
          </li>
        </ul>
      </template>
      <template #footer-start>
        <RButton variant="text" @click="emit('update:modelValue', [])">
          {{ t("settings.controller-layout-reset") }}
        </RButton>
      </template>
      <template #footer>
        <RButton color="primary" @click="open = false">
          {{ t("common.close") }}
        </RButton>
      </template>
    </RDialog>
  </div>
</template>

<style scoped>
.r-home-row-order {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--r-space-2);
  margin: 0 var(--r-row-pad);
}

/* Phones: tools line up on the left under the layout grid. */
html[data-bp~="xs"] .r-home-row-order {
  justify-content: flex-start;
  gap: var(--r-space-1) var(--r-space-2);
}

.r-home-row-order__options {
  margin-bottom: var(--r-space-3);
}

.r-home-row-order__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
}

.r-home-row-order__item {
  display: flex;
  align-items: center;
  padding: var(--r-space-2);
  gap: var(--r-space-2);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  background: var(--r-color-surface);
  cursor: grab;
}

.r-home-row-order__label {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
