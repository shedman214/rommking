import { reactive, watch, type InjectionKey } from "vue";
import { useI18n } from "vue-i18n";
import { useRomSync } from "@/composables/useRomSync";
import { useSnackbar } from "@/composables/useSnackbar";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import storeCollections from "@/stores/collections";
import type { SimpleRom } from "@/stores/roms";

export function useWantToPlay(
  syncLocal?: (romId: number, userId: number, wishlist: boolean) => void,
) {
  const auth = storeAuth();
  const collections = storeCollections();
  const { syncCachedRom } = useRomSync();
  const { t } = useI18n();
  const snackbar = useSnackbar();
  const pending = reactive(new Map<number, number>());

  function canToggle(rom: SimpleRom) {
    return (
      !!rom.id &&
      !!rom.rom_user &&
      rom.rom_user.user_id === auth.user?.id &&
      auth.scopes.includes("roms.user.write")
    );
  }

  function isPending(romId: number) {
    return pending.has(romId) && pending.get(romId) === auth.user?.id;
  }

  // A concurrent collection fetch may have started before the wishlist write.
  async function refreshCollection(userId: number) {
    while (collections.fetchingSmartCollections && auth.user?.id === userId) {
      await new Promise<void>((resolve) => {
        const stop = watch(
          () => collections.fetchingSmartCollections,
          (fetching) => {
            if (!fetching) {
              stop();
              resolve();
            }
          },
          { flush: "sync" },
        );
      });
    }
    if (auth.user?.id === userId) {
      await collections.fetchSmartCollections();
    }
  }

  async function toggle(rom: SimpleRom) {
    const ru = rom.rom_user;
    if (!ru || !canToggle(rom) || isPending(rom.id)) return;
    const userId = ru.user_id;
    const before = ru.wishlist === true;
    const next = !before;
    pending.set(rom.id, userId);

    function apply(wishlist: boolean) {
      if (!ru || auth.user?.id !== userId) return;
      ru.wishlist = wishlist;
      syncCachedRom(rom);
      syncLocal?.(rom.id, userId, wishlist);
    }

    try {
      apply(next);
      await romApi.updateUserRomProps({
        romId: rom.id,
        data: { wishlist: next },
      });
    } catch {
      apply(before);
      if (auth.user?.id === userId) {
        snackbar.error(
          t("rom.snackbar-update-field-failed", {
            field: t("rom.wishlist-no"),
          }),
          { icon: "mdi-alert-circle-outline" },
        );
      }
      return;
    } finally {
      if (pending.get(rom.id) === userId) pending.delete(rom.id);
    }

    // A refresh failure must not undo a write that the server has accepted.
    await refreshCollection(userId).catch(() => undefined);
  }

  return { canToggle, isPending, toggle };
}

export const WANT_TO_PLAY_KEY: InjectionKey<ReturnType<typeof useWantToPlay>> =
  Symbol("home-want-to-play");
