// rommking: the borders a game can be played with, and the one picked for it.
//
// The pick is kept per game in the account's UI settings (bezelChoices), so
// the play screen, the in-game Border button, the game page and streamed
// games all agree. "off" means no border; an unknown key means the default
// (the first border). Games picked before this setting existed kept only an
// on/off flag in this browser, which is still read as a fallback.
import { computed, ref, watch, type Ref } from "vue";
import { useUISettings } from "@/composables/useUISettings";
import { userStorage } from "@/composables/useUserLocalStorage";
import { type GameBezel, getBezels } from "@/services/api/alsoOn";

export const BEZEL_OFF = "off";

function readChoices(raw: unknown): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(
      typeof raw === "string" && raw ? raw : "{}",
    );
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

function legacyHidden(romId: number): boolean {
  try {
    return userStorage.getItem(`player:${romId}:bezel`) === "0";
  } catch {
    // Storage blocked: nothing to read.
    return false;
  }
}

export function useGameBezels(romId: Ref<number | null | undefined>) {
  const { bezelChoices } = useUISettings();
  const options = ref<GameBezel[]>([]);
  const loading = ref(false);

  async function load(id: number | null | undefined) {
    options.value = [];
    if (!id || !Number.isFinite(id)) return;
    loading.value = true;
    try {
      const list = await getBezels(id);
      if (romId.value === id) options.value = list;
    } catch {
      options.value = [];
    } finally {
      loading.value = false;
    }
  }
  watch(romId, (id) => void load(id), { immediate: true });

  // The stored pick: a border key, BEZEL_OFF, or "" for the default.
  const stored = computed(() => {
    const id = romId.value;
    if (!id) return "";
    const pick = readChoices(bezelChoices.value)[String(id)];
    if (pick) return pick;
    return legacyHidden(id) ? BEZEL_OFF : "";
  });

  const chosen = computed<GameBezel | null>(() => {
    if (stored.value === BEZEL_OFF) return null;
    return (
      options.value.find((b) => b.key === stored.value) ??
      options.value[0] ??
      null
    );
  });

  // The key shown as selected: the chosen border's key, BEZEL_OFF, or "" while
  // the list is loading (or failed to load): the default border then stays on.
  const pick = computed({
    get: () =>
      stored.value === BEZEL_OFF ? BEZEL_OFF : (chosen.value?.key ?? ""),
    set: (key: string) => {
      const id = romId.value;
      if (!id) return;
      const all = readChoices(bezelChoices.value);
      all[String(id)] = key;
      bezelChoices.value = JSON.stringify(all);
    },
  });

  // Step to the next border, then Off, then back to the first.
  function next(): GameBezel | null {
    const keys = [...options.value.map((b) => b.key), BEZEL_OFF];
    const at = keys.indexOf(pick.value);
    pick.value = keys[(at + 1) % keys.length] ?? BEZEL_OFF;
    return chosen.value;
  }

  return { options, loading, chosen, pick, next };
}
