<script setup lang="ts">
// ArtworkSubtab: the Media tab's Artwork panel, every art asset and video
// without a subtab of its own, each pinnable to the Overview tab. Editors of
// a ROM backed by a file also manage its media folder files here.
import { storeToRefs } from "pinia";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import ArtworkMediaFolder from "@/components/GameDetails/ArtworkMediaFolder.vue";
import ArtworkStudioDialog from "@/components/GameDetails/ArtworkStudioDialog.vue";
import MediaShelf, {
  type MediaShelfItem,
} from "@/components/GameDetails/MediaShelf.vue";
import PageArtDialog from "@/components/shared/PageArtDialog.vue";
import { useCan } from "@/composables/useCan";
import { usePinnedMedia } from "@/composables/usePinnedMedia";
import { useRomSync } from "@/composables/useRomSync";
import { RButton, REmptyState } from "@/lib";
import { isMediaFolderType, type MediaFolderType } from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import type { DetailedRom } from "@/stores/roms";
import { mediaKey } from "@/utils/mediaKeys";
import { artworkSlotLabel, romArtworkItems } from "@/utils/pinnedMedia";

const props = defineProps<{ rom: DetailedRom; suspended?: boolean }>();

const { t } = useI18n();
const { isPinned, togglePin } = usePinnedMedia(() => props.rom);

const canEditRom = useCan("rom.edit");

// Folder files are named after the ROM's file, so a ROM without one has none.
const editsMediaFolder = computed(
  () =>
    canEditRom.value && !props.rom.is_physical && !props.rom.is_metadata_only,
);

const yourSlots = computed(
  () =>
    new Set(
      (props.rom.resolved_artwork ?? [])
        .filter((a) => a.is_override)
        .map((a) => a.slot),
    ),
);

function folderType(item: MediaShelfItem): MediaFolderType | null {
  const slot = item.key.slice(mediaKey.artwork("").length);
  return item.key === mediaKey.artwork(slot) && isMediaFolderType(slot)
    ? slot
    : null;
}

const artwork = computed(() => romArtworkItems(props.rom));

// Logo and backgrounds for the game's page (uploads, plus fetched art).
const { scopes } = storeToRefs(storeAuth());
const canEdit = computed(() => scopes.value.includes("roms.write"));
const pageArtOpen = ref(false);
const studioOpen = ref(false);
function pageArtFromStudio() {
  studioOpen.value = false;
  pageArtOpen.value = true;
}
const { refetchRom } = useRomSync();
const logoEntry = computed(() =>
  props.rom.resolved_artwork?.find((entry) => entry.slot === "logo"),
);
const backdrops = computed(() =>
  (props.rom.resolved_artwork ?? [])
    .filter((entry) => entry.slot === "fanart")
    .map((entry) => ({ url: entry.url, fileName: entry.file_name ?? null })),
);
const folder = ref<InstanceType<typeof ArtworkMediaFolder> | null>(null);
const busyType = computed(() => folder.value?.busyType ?? null);

// Replace, and remove for your own file, on each slot a media folder file can fill.
const folderActions = computed(() => {
  const actions = new Map<
    string,
    { icon: string; label: string; loading: boolean; run: () => void }[]
  >();
  for (const item of artwork.value) {
    const type = folderType(item);
    if (!type) continue;
    const label = artworkSlotLabel(type);
    actions.set(item.key, [
      {
        icon: "mdi-swap-horizontal",
        label: t("rom.media-replace", { type: label }),
        loading: busyType.value === type,
        run: () => folder.value?.replace(type),
      },
      ...(yourSlots.value.has(type)
        ? [
            {
              icon: "mdi-delete-outline",
              label: t("rom.media-remove", { type: label }),
              loading: false,
              run: () => void folder.value?.remove(type),
            },
          ]
        : []),
    ]);
  }
  return actions;
});
</script>

<template>
  <div class="r-art">
    <div v-if="canEdit" class="r-art__toolbar">
      <RButton
        size="small"
        variant="flat"
        prepend-icon="mdi-palette-outline"
        @click="studioOpen = true"
      >
        {{ t("rom.studio-title") }}
      </RButton>
      <RButton
        size="small"
        variant="outlined"
        prepend-icon="mdi-image-edit-outline"
        @click="pageArtOpen = true"
      >
        {{ t("rom.page-art-edit") }}
      </RButton>
    </div>
    <ArtworkStudioDialog
      v-if="canEdit"
      v-model="studioOpen"
      :rom="rom"
      @open-page-art="pageArtFromStudio"
    />
    <PageArtDialog
      v-if="canEdit"
      v-model="pageArtOpen"
      :target="{ kind: 'rom', id: rom.id }"
      :themes="rom.resolved_artwork?.filter((a) => a.slot === 'theme') ?? []"
      :bezel="rom.resolved_artwork?.find((a) => a.slot === 'bezel') ?? null"
      :platform-id="rom.platform_id"
      :platform-name="rom.platform_display_name"
      :logo-url="logoEntry?.url ?? null"
      :has-custom-logo="logoEntry?.file_name === 'custom.png'"
      :backdrops="backdrops"
      @changed="refetchRom(rom.id)"
    />
    <REmptyState
      v-if="artwork.length === 0"
      icon="mdi-image-off-outline"
      :title="t('rom.artwork-empty')"
    />

    <MediaShelf
      v-else
      :items="artwork"
      captions
      :suspended="suspended"
      :is-pinned="isPinned"
      @toggle-pin="togglePin"
    >
      <template v-if="editsMediaFolder" #actions="{ item }">
        <RButton
          v-for="action in folderActions.get(item.key) ?? []"
          :key="action.icon"
          :icon="action.icon"
          size="small"
          variant="flat"
          class="r-art__action"
          :loading="action.loading"
          :disabled="busyType !== null"
          :aria-label="action.label"
          :tooltip="action.label"
          @click="action.run"
        />
      </template>
    </MediaShelf>

    <ArtworkMediaFolder v-if="editsMediaFolder" ref="folder" :rom="rom" />
  </div>
</template>

<style scoped>
.r-art__toolbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-bottom: 10px;
}
.r-art {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--r-color-border-strong) transparent;
  padding-right: 4px;
}

/* Sits on artwork, so it needs the fixed overlay scrim to stay legible. */
.r-button.r-art__action {
  background: var(--r-color-overlay-scrim-strong);
  color: var(--r-color-overlay-fg);
}
</style>
