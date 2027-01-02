import { computed, shallowRef } from "vue";
import { useCan } from "@/composables/useCan";
import { useCanPlay } from "@/composables/useCanPlay";
import storeHeartbeat from "@/stores/heartbeat";
import type { SimpleRom } from "@/stores/roms";
import { playerPath, selectPlayerSlug } from "@/utils/playerPath";
import {
  createBulkSteamShortcutManifest,
  downloadSteamShortcutManifest,
  preferredSteamBrowser,
  STEAM_SHORTCUT_LIMIT,
} from "@/utils/steamShortcut";

export function useSteamShortcutBulk(getRoms: () => SimpleRom[]) {
  const candidate = shallowRef<SimpleRom | null>(null);
  const heartbeat = storeHeartbeat();
  const canPlay = useCan("rom.play");
  const canStream = useCan("stream.start");
  const play = useCanPlay(() => candidate.value);
  const available = {
    stream: play.canPlayStream,
    jsdos: play.canPlayJsDos,
    ejs: play.canPlayEJS,
    pico8: play.canPlayPico8,
    easyrpg: play.canPlayEasyRpg,
    parchment: play.canPlayParchment,
    ruffle: play.canPlayRuffle,
  };
  const canExport = computed(
    () =>
      (canPlay.value || canStream.value) &&
      getRoms().some((rom) => rom.has_file_on_disk),
  );

  function exportSelected() {
    const roms = getRoms();
    if (!canExport.value) return { exported: 0, skipped: roms.length };
    if (roms.length > STEAM_SHORTCUT_LIMIT)
      throw new Error("Steam shortcut limit exceeded");
    const entries: Array<{ rom: SimpleRom; path: string }> = [];
    try {
      for (const rom of roms) {
        if (!rom.has_file_on_disk) continue;
        candidate.value = rom;
        const slug =
          selectPlayerSlug(available, "local", heartbeat.connected) ??
          selectPlayerSlug(available, "auto", heartbeat.connected);
        if (slug) entries.push({ rom, path: playerPath(rom.id, slug) });
      }
    } finally {
      candidate.value = null;
    }
    if (entries.length) {
      const manifest = createBulkSteamShortcutManifest(
        entries,
        window.location.origin,
        preferredSteamBrowser(navigator.userAgent),
      );
      downloadSteamShortcutManifest(manifest, "romking-srm-selection.json");
    }
    return { exported: entries.length, skipped: roms.length - entries.length };
  }

  return { canExport, exportSelected };
}
