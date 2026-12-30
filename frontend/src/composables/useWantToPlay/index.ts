import { reactive, watch, type InjectionKey } from "vue";
import { useI18n } from "vue-i18n";
import type { RomUserSchema } from "@/__generated__";
import { useRomSync } from "@/composables/useRomSync";
import { useSnackbar } from "@/composables/useSnackbar";
import romApi from "@/services/api/rom";
import storeAuth from "@/stores/auth";
import storeCollections from "@/stores/collections";
import type { SimpleRom } from "@/stores/roms";
import { settleWithLimit } from "@/utils/settleWithLimit";

// The API supplies a dummy user row for games the user has never interacted with.
export function isRomUserForAccount(
  romUser: RomUserSchema | null | undefined,
  userId: number,
): romUser is RomUserSchema {
  return (
    !!romUser &&
    (romUser.user_id === userId ||
      (romUser.id === -1 && romUser.user_id === -1))
  );
}

export function useWantToPlay(
  syncLocal?: (
    romId: number,
    userId: number,
    wishlist: boolean,
    saved?: RomUserSchema,
  ) => void,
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
      auth.user != null &&
      isRomUserForAccount(rom.rom_user, auth.user.id) &&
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

  async function write(rom: SimpleRom, next: boolean, userId: number) {
    const ru = rom.rom_user;
    if (
      !ru ||
      auth.user?.id !== userId ||
      !canToggle(rom) ||
      isPending(rom.id)
    ) {
      return false;
    }
    const before = ru.wishlist === true;
    if (before === next) return true;
    pending.set(rom.id, userId);

    function apply(wishlist: boolean, saved?: RomUserSchema) {
      if (
        auth.user?.id !== userId ||
        !isRomUserForAccount(rom.rom_user, userId)
      )
        return;
      if (saved && rom.rom_user.id === -1) rom.rom_user = saved;
      else rom.rom_user.wishlist = wishlist;
      syncCachedRom(rom);
      if (saved) syncLocal?.(rom.id, userId, wishlist, saved);
      else syncLocal?.(rom.id, userId, wishlist);
    }

    try {
      apply(next);
      const { data: saved } = await romApi.updateUserRomProps({
        romId: rom.id,
        data: { wishlist: next },
      });
      if (ru.id === -1) apply(next, saved);
    } catch {
      apply(before);
      return false;
    } finally {
      if (pending.get(rom.id) === userId) pending.delete(rom.id);
    }

    return true;
  }

  async function toggle(rom: SimpleRom) {
    const userId = auth.user?.id;
    if (userId === undefined || !canToggle(rom) || isPending(rom.id)) return;
    if (!(await write(rom, rom.rom_user?.wishlist !== true, userId))) {
      if (auth.user?.id === userId) {
        snackbar.error(
          t("rom.snackbar-update-field-failed", {
            field: t("rom.wishlist-no"),
          }),
          { icon: "mdi-alert-circle-outline" },
        );
      }
      return;
    }
    // A refresh failure must not undo a write that the server has accepted.
    await refreshCollection(userId).catch(() => undefined);
  }

  async function setMany(roms: readonly SimpleRom[], wishlist: boolean) {
    const userId = auth.user?.id;
    if (userId === undefined) return [];
    const results = await settleWithLimit(roms, 4, (rom) =>
      write(rom, wishlist, userId),
    );
    const saved = roms.filter((_, i) => {
      const result = results[i];
      return result?.status === "fulfilled" && result.value;
    });
    if (saved.length > 0 && auth.user?.id === userId) {
      await refreshCollection(userId).catch(() => undefined);
    }
    return saved;
  }

  return { canToggle, isPending, toggle, setMany };
}

export const WANT_TO_PLAY_KEY: InjectionKey<ReturnType<typeof useWantToPlay>> =
  Symbol("home-want-to-play");
