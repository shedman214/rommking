<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import CollectionMosaic from "@/components/Collections/CollectionMosaic.vue";
import { RButton, RDialog } from "@/lib";
import storeCollectionAppearance from "@/stores/collectionAppearance";
import {
  COLLECTION_ICONS,
  COLLECTION_STYLES,
  DEFAULT_COLLECTION_APPEARANCE,
  type CollectionAppearanceKind,
} from "@/utils/collectionAppearance";

const props = defineProps<{
  modelValue: boolean;
  id: string | number;
  kind: CollectionAppearanceKind;
  covers: string[];
}>();
const emit = defineEmits<{ "update:modelValue": [boolean] }>();
const { t } = useI18n();
const appearanceStore = storeCollectionAppearance();
const draft = ref(appearanceStore.get(props.kind, props.id));

watch(
  [() => props.modelValue, () => props.kind, () => props.id],
  () => {
    if (props.modelValue) {
      draft.value = appearanceStore.get(props.kind, props.id);
    }
  },
  { immediate: true },
);

function save() {
  appearanceStore.set(props.kind, props.id, draft.value);
  emit("update:modelValue", false);
}
</script>

<template>
  <RDialog
    :model-value="modelValue"
    width="520"
    scroll-content
    cancelable
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #header>{{ t("collection.appearance") }}</template>
    <template #content>
      <div class="r-collection-appearance">
        <div class="r-collection-appearance__preview">
          <CollectionMosaic :covers="covers" :appearance="draft" />
        </div>
        <p>{{ t("collection.appearance-local") }}</p>
        <div class="r-collection-appearance__options">
          <RButton
            v-for="style in COLLECTION_STYLES"
            :key="style.id"
            variant="outlined"
            :color="draft.style === style.id ? 'primary' : undefined"
            :aria-pressed="draft.style === style.id"
            @click="draft.style = style.id"
          >
            {{ t(style.label) }}
          </RButton>
        </div>
        <h3>{{ t("collection.appearance-icon") }}</h3>
        <div class="r-collection-appearance__options">
          <RButton
            v-for="option in COLLECTION_ICONS"
            :key="option.icon"
            :icon="option.icon"
            variant="outlined"
            :color="draft.icon === option.icon ? 'primary' : undefined"
            :aria-label="t(option.label)"
            :aria-pressed="draft.icon === option.icon"
            :tooltip="t(option.label)"
            @click="draft.icon = option.icon"
          />
        </div>
        <RButton
          variant="text"
          @click="draft = { ...DEFAULT_COLLECTION_APPEARANCE }"
        >
          {{ t("settings.controller-layout-reset") }}
        </RButton>
      </div>
    </template>
    <template #footer>
      <RButton color="primary" @click="save">{{ t("common.save") }}</RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.r-collection-appearance {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-3);
}
.r-collection-appearance__preview {
  width: min(140px, 100%);
  align-self: center;
}
.r-collection-appearance p {
  color: var(--r-color-fg-secondary);
  margin: 0;
}
.r-collection-appearance h3 {
  margin: 0;
  font-size: var(--r-font-size-md);
}
.r-collection-appearance__options {
  display: flex;
  flex-wrap: wrap;
  gap: var(--r-space-2);
}
</style>
