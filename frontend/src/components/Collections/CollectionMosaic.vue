<script setup lang="ts">
// CollectionMosaic: 2×2 cover grid for collection artwork. Feature
// component used by CollectionTile and the collection info panel.
// Behaviour:
//   * 0 covers → empty state with a bookmark glyph
//   * 1 cover  → fills the whole tile
//   * 2-3 covers → 2x2 grid, covers cycle to fill the 4 slots so the
//     mosaic never shows an empty square
//   * 4+ covers → 2x2 grid using the first 4
// Default aspect is portrait (140/188, same ratio game covers use) so
// collection artwork reads as cover-art, not a square thumbnail.
import { computed } from "vue";
import { RIcon } from "@/lib";
import storeCollectionAppearance from "@/stores/collectionAppearance";
import {
  DEFAULT_COLLECTION_APPEARANCE,
  normalizeCollectionAppearance,
  type CollectionAppearance,
  type CollectionAppearanceKind,
} from "@/utils/collectionAppearance";

defineOptions({ inheritAttrs: false });

interface Props {
  covers?: (string | null | undefined)[];
  aspectRatio?: string;
  radius?: string;
  collectionId?: number | string | undefined;
  collectionKind?: CollectionAppearanceKind | undefined;
  appearance?: CollectionAppearance | undefined;
}

const props = withDefaults(defineProps<Props>(), {
  covers: () => [],
  aspectRatio: "140 / 188",
  radius: "var(--r-radius-lg)",
  collectionId: undefined,
  collectionKind: undefined,
  appearance: undefined,
});

const appearanceStore = storeCollectionAppearance();
const resolvedAppearance = computed(() => {
  if (props.appearance) return normalizeCollectionAppearance(props.appearance);
  if (props.collectionKind && props.collectionId != null) {
    return appearanceStore.get(props.collectionKind, props.collectionId);
  }
  return DEFAULT_COLLECTION_APPEARANCE;
});

const isIconOnly = computed(() => resolvedAppearance.value.style === "icon");

const displayCovers = computed(() =>
  (props.covers ?? []).filter((c): c is string => Boolean(c)),
);

// Mosaic slots: if we have 2 or 3 covers, cycle through them so every
// slot is filled. Deterministic (index % len) instead of random so the
// mosaic doesn't shuffle between re-renders.
const mosaicSlots = computed(() => {
  const src = displayCovers.value;
  if (src.length === 0) return [];
  return Array.from({ length: 4 }, (_, i) => src[i % src.length]);
});
</script>

<template>
  <div
    class="coll-mosaic"
    :class="{
      'coll-mosaic--single':
        displayCovers.length <= 1 || resolvedAppearance.style !== 'mosaic',
    }"
    :style="{ aspectRatio, borderRadius: radius }"
  >
    <div
      v-if="resolvedAppearance.style === 'folder'"
      class="coll-mosaic__folder"
    >
      <div class="coll-mosaic__folder-covers">
        <img
          v-for="(cover, i) in displayCovers.slice(0, 3)"
          :key="`folder-${i}`"
          :src="cover"
          alt=""
          loading="lazy"
          decoding="async"
        />
      </div>
      <div class="coll-mosaic__folder-front">
        <RIcon :icon="resolvedAppearance.icon" size="20" />
      </div>
    </div>
    <div
      v-else-if="isIconOnly || !displayCovers.length"
      class="coll-mosaic__empty"
      :class="{ 'coll-mosaic__empty--icon': isIconOnly }"
    >
      <RIcon :icon="resolvedAppearance.icon" :size="isIconOnly ? 32 : 20" />
    </div>
    <template v-else-if="displayCovers.length === 1">
      <img
        :src="displayCovers[0] ?? undefined"
        alt=""
        loading="lazy"
        decoding="async"
      />
    </template>
    <template v-else>
      <img
        v-for="(cover, i) in mosaicSlots"
        :key="`m-${i}`"
        :src="cover"
        alt=""
        loading="lazy"
        decoding="async"
      />
    </template>
    <span
      v-if="
        resolvedAppearance.style === 'mosaic' &&
        displayCovers.length &&
        resolvedAppearance.icon !== DEFAULT_COLLECTION_APPEARANCE.icon
      "
      class="coll-mosaic__custom-icon"
      aria-hidden="true"
    >
      <RIcon :icon="resolvedAppearance.icon" size="16" />
    </span>
  </div>
</template>

<style scoped>
.coll-mosaic {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  overflow: hidden;
  background: var(--r-color-bg-elevated);
  width: 100%;
}

.coll-mosaic--single {
  grid-template-columns: 1fr;
  grid-template-rows: 1fr;
}

.coll-mosaic img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.coll-mosaic__empty {
  grid-column: 1 / -1;
  grid-row: 1 / -1;
  display: grid;
  place-items: center;
  color: var(--r-color-fg-faint);
}

.coll-mosaic__empty--icon {
  color: var(--r-color-brand-primary);
  background: color-mix(
    in srgb,
    var(--r-color-brand-primary) 10%,
    var(--r-color-bg-elevated)
  );
}
.coll-mosaic__custom-icon {
  position: absolute;
  bottom: 5%;
  right: 5%;
  display: grid;
  place-items: center;
  padding: var(--r-space-1);
  border-radius: var(--r-radius-sm);
  background: var(--r-color-bg-elevated);
  color: var(--r-color-brand-primary);
}
.coll-mosaic__folder {
  position: absolute;
  inset: 12% 7%;
  border-radius: var(--r-radius-lg);
  background: color-mix(
    in srgb,
    var(--r-color-brand-primary) 18%,
    var(--r-color-surface)
  );
}
.coll-mosaic__folder::before {
  position: absolute;
  content: "";
  left: 0;
  top: -8%;
  width: 45%;
  height: 18%;
  border-radius: var(--r-radius-md);
  background: inherit;
}
.coll-mosaic__folder-covers {
  position: absolute;
  inset: 6% 4% 19%;
  display: flex;
  justify-content: center;
  align-items: center;
}
.coll-mosaic__folder-covers img {
  width: 48%;
  height: auto;
  aspect-ratio: 2 / 3;
  margin-inline: -9%;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-sm);
  box-shadow: var(--r-elev-2);
}
.coll-mosaic__folder-covers img:first-child:not(:only-child) {
  transform: rotate(-9deg);
}
.coll-mosaic__folder-covers img:last-child:not(:only-child) {
  transform: rotate(9deg);
}
.coll-mosaic__folder-front {
  position: absolute;
  inset: auto 0 0;
  height: 40%;
  display: grid;
  place-items: center;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  color: var(--r-color-brand-primary);
  background: var(--r-color-bg-elevated);
}
</style>
