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
import { storeToRefs } from "pinia";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import CollectionAppearanceDialog from "@/components/Collections/CollectionAppearanceDialog.vue";
import CollectionMosaic from "@/components/Collections/CollectionMosaic.vue";
import InfoPanel from "@/components/Gallery/InfoPanel.vue";
import DocsLink from "@/components/shared/DocsLink.vue";
import HeroBackdrop from "@/components/shared/HeroBackdrop.vue";
import PageArtDialog from "@/components/shared/PageArtDialog.vue";
import Stat from "@/components/shared/Stat.vue";
import { RButton, RTabNav } from "@/lib";
import type { RTabNavItem } from "@/lib";
import storeAuth from "@/stores/auth";
import storeCollections from "@/stores/collections";
import type {
  Collection,
  SmartCollection,
  VirtualCollection,
} from "@/stores/collections";
import type { DocsTopic } from "@/utils/docsLinks";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();

type AnyCollection = Collection | VirtualCollection | SmartCollection;

const KIND_DOCS = {
  regular: "collections",
  smart: "smart-collections",
  virtual: "virtual-collections",
} as const satisfies Record<string, DocsTopic>;

const props = defineProps<{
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

// Virtual collections can carry a logo and wide background images.
type PageArt = {
  path_logo?: string | null;
  path_backdrops?: string[];
  backdrop_files?: (string | null)[];
  has_custom_logo?: boolean;
};
const art = computed(() => props.collection as PageArt);
const backdropUrls = computed(() => art.value.path_backdrops ?? []);
const backdrops = computed(() =>
  backdropUrls.value.map((url, i) => ({
    url,
    fileName: art.value.backdrop_files?.[i] ?? null,
  })),
);

const { scopes } = storeToRefs(storeAuth());
const canEditArt = computed(
  () => props.kind === "virtual" && scopes.value.includes("roms.write"),
);
const pageArtOpen = ref(false);
const appearanceOpen = ref(false);
const collectionsStore = storeCollections();
function onArtChanged() {
  void collectionsStore.refreshVirtualCollection(String(props.collection.id));
}
</script>

<template>
  <div
    class="r-coll-head"
    :class="{ 'r-coll-head--hero': backdropUrls.length > 0 }"
  >
    <HeroBackdrop :srcs="backdropUrls" fill />
    <div class="r-coll-head__content">
      <InfoPanel :title="collection.name">
        <template #cover>
          <div
            class="r-coll__panel-cover"
            :style="{
              viewTransitionName: `coll-cover-${kind}-${collection.id}`,
            }"
          >
            <CollectionMosaic
              :covers="covers"
              :collection-id="collection.id"
              :collection-kind="kind"
              aspect-ratio="140 / 188"
            />
          </div>
        </template>

        <template v-if="art.path_logo" #title>
          <img
            class="r-coll__logo"
            :src="art.path_logo ?? undefined"
            :alt="collection.name"
          />
        </template>

        <template #eyebrow>
          <span class="r-coll__kind">
            <span class="r-eyebrow">{{ kindLabel }}</span>
            <DocsLink :docs="KIND_DOCS[kind]" :topic="kindLabel" />
          </span>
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
            icon="mdi-palette-outline"
            rounded="circle"
            :aria-label="t('collection.appearance')"
            :tooltip="t('collection.appearance')"
            @click="appearanceOpen = true"
          />
          <RButton
            v-if="canEditArt"
            variant="outlined"
            surface
            icon="mdi-image-edit-outline"
            rounded="circle"
            :aria-label="t('rom.page-art-edit')"
            :tooltip="t('rom.page-art-edit')"
            @click="pageArtOpen = true"
          />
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
    <CollectionAppearanceDialog
      v-if="appearanceOpen"
      :key="`${kind}:${collection.id}`"
      v-model="appearanceOpen"
      :id="collection.id"
      :kind="kind"
      :covers="covers"
    />
    <PageArtDialog
      v-if="canEditArt"
      v-model="pageArtOpen"
      :target="{ kind: 'collection', id: String(collection.id) }"
      :logo-url="art.path_logo ?? null"
      :has-custom-logo="!!art.has_custom_logo"
      :backdrops="backdrops"
      @changed="onArtChanged"
    />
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

.r-coll__kind {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.r-coll__tabs {
  /* Tuck the nav up against the InfoPanel's bottom padding so the
     two read as a single head band: same vocabulary as PlatformHead. */
  margin-top: -8px;
}
</style>
