<script setup lang="ts">
// ArtworkSubtab: the Media tab's Artwork panel, every art asset and video
// without a subtab of its own, each pinnable to the Overview tab.
import { storeToRefs } from "pinia";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import MediaShelf from "@/components/GameDetails/MediaShelf.vue";
import PageArtDialog from "@/components/shared/PageArtDialog.vue";
import { usePinnedMedia } from "@/composables/usePinnedMedia";
import { useRomSync } from "@/composables/useRomSync";
import { RButton, REmptyState } from "@/lib";
import storeAuth from "@/stores/auth";
import type { DetailedRom } from "@/stores/roms";
import { romArtworkItems } from "@/utils/pinnedMedia";

const props = defineProps<{ rom: DetailedRom; suspended?: boolean }>();

const { t } = useI18n();
const { isPinned, togglePin } = usePinnedMedia(() => props.rom);

const artwork = computed(() => romArtworkItems(props.rom));

// Logo and backgrounds for the game's page (uploads, plus fetched art).
const { scopes } = storeToRefs(storeAuth());
const canEdit = computed(() => scopes.value.includes("roms.write"));
const pageArtOpen = ref(false);
const { refetchRom } = useRomSync();
const logoEntry = computed(() =>
  props.rom.resolved_artwork?.find((entry) => entry.slot === "logo"),
);
const backdrops = computed(() =>
  (props.rom.resolved_artwork ?? [])
    .filter((entry) => entry.slot === "fanart")
    .map((entry) => ({ url: entry.url, fileName: entry.file_name ?? null })),
);
</script>

<template>
  <div class="r-art">
    <div v-if="canEdit" class="r-art__toolbar">
      <RButton
        size="small"
        variant="outlined"
        prepend-icon="mdi-image-edit-outline"
        @click="pageArtOpen = true"
      >
        {{ t("rom.page-art-edit") }}
      </RButton>
    </div>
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
    />
  </div>
</template>

<style scoped>
.r-art__toolbar {
  display: flex;
  justify-content: flex-end;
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
</style>
