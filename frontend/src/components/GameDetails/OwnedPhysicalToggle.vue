<script setup lang="ts">
// rommking: "I own this on cartridge/disc", per user, with the region of the
// copy. Feeds the library's Status filter ("Owned physically"), so a player
// can see what they own for real next to what they emulate. Any game can go
// on "Want to play" (the "wishlist" flag and Status filter), which also takes
// in the player's RetroAchievements Want to Play list. Marking a game also
// makes (once) and refreshes the player's "Want to play" smart collection.
// Optimistic like MainSiblingToggle: flip locally, save, revert on failure.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { RomUserData } from "@/__generated__";
import { useRomSync } from "@/composables/useRomSync";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton } from "@/lib";
import romApi from "@/services/api/rom";
import storeCollections from "@/stores/collections";
import type { DetailedRom } from "@/stores/roms";

const props = defineProps<{ rom: DetailedRom }>();

const { t } = useI18n();
const snackbar = useSnackbar();
const { syncCachedRom } = useRomSync();
const collectionsStore = storeCollections();

const COMMON_REGIONS = ["USA", "Europe", "Japan"];

const owned = computed(() => props.rom.rom_user?.owned_physical === true);
const region = computed(() => props.rom.rom_user?.owned_region ?? null);
const wished = computed(() => props.rom.rom_user?.wishlist === true);

// This file's own regions first, then the usual three, without repeats.
const regionChoices = computed(() => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of [...(props.rom.regions ?? []), ...COMMON_REGIONS]) {
    const key = r.trim();
    if (key && !seen.has(key.toLowerCase())) {
      seen.add(key.toLowerCase());
      out.push(key);
    }
  }
  return out.slice(0, 6);
});

async function save(data: Partial<RomUserData>) {
  const ru = props.rom.rom_user;
  if (!ru) return;
  const before = {
    owned_physical: ru.owned_physical,
    owned_region: ru.owned_region,
    wishlist: ru.wishlist,
  };
  Object.assign(ru, data);
  syncCachedRom(props.rom);
  try {
    await romApi.updateUserRomProps({ romId: props.rom.id, data });
    // The server keeps the Want to play collection; show its new count.
    if ("wishlist" in data) void collectionsStore.fetchSmartCollections();
  } catch {
    Object.assign(ru, before);
    syncCachedRom(props.rom);
    snackbar.error(t("rom.owned-physical-failed"), {
      icon: "mdi-alert-circle-outline",
    });
  }
}

function toggleOwned() {
  if (owned.value) {
    void save({ owned_physical: false, owned_region: "" });
  } else {
    void save({
      owned_physical: true,
      owned_region: region.value || props.rom.regions?.[0] || "",
    });
  }
}

function toggleWishlist() {
  void save({ wishlist: !wished.value });
}

function pickRegion(r: string) {
  void save({ owned_region: region.value === r ? "" : r });
}
</script>

<template>
  <div v-if="rom.rom_user" class="owned-physical">
    <RButton
      size="small"
      :variant="owned ? 'flat' : 'outlined'"
      :color="owned ? 'primary' : undefined"
      :prepend-icon="owned ? 'mdi-disc' : 'mdi-disc-alert'"
      :aria-pressed="owned"
      @click="toggleOwned"
    >
      {{ owned ? t("rom.owned-physical-yes") : t("rom.owned-physical-no") }}
    </RButton>
    <template v-if="owned">
      <RButton
        v-for="r in regionChoices"
        :key="r"
        size="small"
        :variant="region === r ? 'translucent' : 'text'"
        :aria-pressed="region === r"
        @click="pickRegion(r)"
      >
        {{ r }}
      </RButton>
    </template>
    <RButton
      size="small"
      :variant="wished ? 'flat' : 'outlined'"
      :color="wished ? 'primary' : undefined"
      :prepend-icon="
        wished ? 'mdi-bookmark-check' : 'mdi-bookmark-plus-outline'
      "
      :aria-pressed="wished"
      @click="toggleWishlist"
    >
      {{ wished ? t("rom.wishlist-yes") : t("rom.wishlist-no") }}
    </RButton>
  </div>
</template>

<style scoped>
.owned-physical {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
</style>
