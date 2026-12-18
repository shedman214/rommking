<script setup lang="ts">
// CollectionHead: the collection-context strip that sits above the
// gallery / settings tab body. Mirrors `PlatformHead` in shape: an
// InfoPanel (4-cover mosaic + eyebrow + name + description +
// stats) plus the RTabNav underneath. Re-used in two render branches
// inside Collection.vue:
//
//   1. Library tab: passed to `GalleryShell`'s `#header` slot so the
//      head scrolls naturally with the cards (and the toolbar pins
//      below it).
//
//   2. Settings tab: above the tab body, scrolling with it.
import { useI18n } from "vue-i18n";
import CollectionMosaic from "@/components/Collections/CollectionMosaic.vue";
import InfoPanel from "@/components/Gallery/InfoPanel.vue";
import HeroBackdrop from "@/components/shared/HeroBackdrop.vue";
import Stat from "@/components/shared/Stat.vue";
import { RButton, RTabNav } from "@/lib";
import type { RTabNavItem } from "@/lib";
import type {
  Collection,
  SmartCollection,
  VirtualCollection,
} from "@/stores/collections";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();

// Virtual collections can carry a logo and a wide background image.
function artOf(
  c: AnyCollection,
  key: "path_logo" | "path_hero",
): string | null {
  const art = c as { path_logo?: string | null; path_hero?: string | null };
  return art[key] ?? null;
}

type AnyCollection = Collection | VirtualCollection | SmartCollection;

defineProps<{
  collection: AnyCollection;
  /** Kind drives the eyebrow label and the `viewTransitionName` so
   *  shared-element transitions stay stable across the three route
   *  shapes. */
  kind: "regular" | "virtual" | "smart";
  kindLabel: string;
  description: string;
  covers: string[];
  tab: string;
  tabs: RTabNavItem[];
  canDownload: boolean;
  randomLoading?: boolean;
}>();

defineEmits<{
  (e: "update:tab", v: string): void;
  (e: "random"): void;
  (e: "download"): void;
}>();
</script>

<template>
  <div
    class="r-coll-head"
    :class="{ 'r-coll-head--hero': artOf(collection, 'path_hero') }"
  >
    <HeroBackdrop :src="artOf(collection, 'path_hero')" fill />
    <div class="r-coll-head__content">
      <InfoPanel :title="collection.name">
        <template #cover>
          <div
            class="r-coll__panel-cover"
            :style="{
              viewTransitionName: `coll-cover-${kind}-${collection.id}`,
            }"
          >
            <CollectionMosaic :covers="covers" aspect-ratio="140 / 188" />
          </div>
        </template>

        <template v-if="artOf(collection, 'path_logo')" #title>
          <img
            class="r-coll__logo"
            :src="artOf(collection, 'path_logo') ?? undefined"
            :alt="collection.name"
          />
        </template>

        <template #eyebrow>
          <span class="r-eyebrow">{{ kindLabel }}</span>
        </template>

        <template v-if="description" #description>
          {{ description }}
        </template>

        <template #stats>
          <Stat
            :value="collection.rom_count"
            :label="t('common.games')"
            :remember-as="`collection-${kind}-${collection.id}:games`"
          />
        </template>

        <template #actions>
          <RButton
            variant="outlined"
            surface
            icon="mdi-shuffle-variant"
            rounded="circle"
            :loading="randomLoading"
            :disabled="collection.rom_count === 0"
            :aria-label="t('platform.random-rom')"
            :tooltip="t('platform.random-rom')"
            @click="$emit('random')"
          />
          <RButton
            v-if="canDownload"
            variant="outlined"
            surface
            icon="mdi-download"
            rounded="circle"
            :disabled="collection.rom_count === 0"
            :aria-label="t('collection.download-collection')"
            :tooltip="t('collection.download-collection')"
            @click="$emit('download')"
          />
        </template>
      </InfoPanel>

      <RTabNav
        :model-value="tab"
        :items="tabs"
        class="r-coll__tabs"
        @update:model-value="(v) => $emit('update:tab', v)"
      />
    </div>
  </div>
</template>

<style scoped>
.r-coll-head {
  position: relative;
}
.r-coll-head__content {
  position: relative;
  z-index: 2;
}
.r-coll__logo {
  display: block;
  max-width: min(440px, 100%);
  max-height: 120px;
  object-fit: contain;
  object-position: left center;
  filter: drop-shadow(0 4px 14px rgb(0 0 0 / 0.55));
}
html[data-bp~="xs"] .r-coll__logo {
  object-position: center;
  margin: 0 auto;
}
.r-coll__panel-cover {
  width: var(--r-coll-cover-w);
  height: var(--r-coll-cover-h);
  border-radius: var(--r-radius-lg);
  overflow: hidden;
  box-shadow: var(--r-elev-2);
}

/* Match the collection-index card covers (which fill a ~150px grid cell on
   phones): the InfoPanel stacks and centres the cover on xs, so there's room
   for a proper hero instead of the old cramped 100px thumbnail. */
html[data-bp~="xs"] .r-coll__panel-cover {
  width: var(--r-coll-cover-w-xs);
  height: var(--r-coll-cover-h-xs);
}

.r-coll__tabs {
  /* Tuck the nav up against the InfoPanel's bottom padding so the
     two read as a single head band: same vocabulary as PlatformHead. */
  margin-top: -8px;
}
</style>
