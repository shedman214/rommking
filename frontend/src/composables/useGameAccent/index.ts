import { computed, onScopeDispose, watch, type Ref } from "vue";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { loadArtworkAccent } from "@/utils/artworkAccent";
import { gameArtworkAccent } from "@/utils/themePalette";

export function useGameAccentPreference() {
  return useUserLocalStorage("settings.gameArtworkAccent", false);
}

let owner: symbol | null = null;

/** Temporarily override the saved accent while a game detail page is open. */
export function useGameAccent(cover: Readonly<Ref<string | null>>) {
  const enabled = useGameAccentPreference();
  const source = computed(() => (enabled.value ? cover.value : null));
  const id = Symbol("game-accent");
  owner = id;

  watch(
    source,
    (url, _previous, onCleanup) => {
      if (owner !== id) return;
      gameArtworkAccent.value = "";
      if (!url) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void loadArtworkAccent(url, controller.signal).then((accent) => {
        if (owner === id && !controller.signal.aborted) {
          gameArtworkAccent.value = accent;
        }
      });
    },
    { immediate: true, flush: "sync" },
  );

  onScopeDispose(() => {
    if (owner !== id) return;
    owner = null;
    gameArtworkAccent.value = "";
  });
}
