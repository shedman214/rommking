import { useEventListener } from "@vueuse/core";
import { computed, onBeforeUnmount, watch } from "vue";
import { useInputModality } from "@/composables/useInputModality";
import { useUISettings } from "@/composables/useUISettings";
import storePlaying from "@/stores/playing";
import {
  createUiSoundPlayer,
  resolveUiSoundTheme,
  type UiSoundAction,
} from "@/utils/uiSound";

const player = createUiSoundPlayer();

export function useUiSound() {
  const { uiSoundTheme, uiSoundVolume } = useUISettings();
  const playing = storePlaying();
  const { modality } = useInputModality();
  const theme = computed(() => resolveUiSoundTheme(uiSoundTheme.value));

  function allowed() {
    return (
      theme.value !== "off" &&
      !playing.playing &&
      !playing.stageActive &&
      document.visibilityState !== "hidden"
    );
  }

  function play(action: UiSoundAction) {
    return player.play(theme.value, action, uiSoundVolume.value, allowed);
  }

  function install() {
    const target = (event: Event) =>
      event.target instanceof Element
        ? event.target.closest(
            "button, a[href], [role=button], [role=menuitem], [role=option], input[type=checkbox], input[type=radio]",
          )
        : null;
    function onClick(event: MouseEvent) {
      const control = target(event);
      if (!control || (!event.isTrusted && modality.value !== "pad")) return;
      if (
        control.closest("[disabled], [aria-disabled=true], [inert]") ||
        control.closest("[data-ui-sound-preview]")
      )
        return;
      void play("activate");
    }
    function onFocus(event: FocusEvent) {
      if (modality.value !== "key" && modality.value !== "pad") return;
      if (target(event)) void play("focus");
    }
    function onKey(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.repeat &&
        (event.isTrusted || modality.value === "pad")
      )
        void play("back");
    }
    useEventListener(document, "click", onClick, { capture: true });
    useEventListener(document, "focusin", onFocus);
    useEventListener(window, "keydown", onKey);
    useEventListener(document, "visibilitychange", () => {
      if (!allowed()) player.stop();
    });
    watch(
      [theme, uiSoundVolume, () => playing.playing, () => playing.stageActive],
      () => player.stop(),
      { flush: "sync" },
    );
    onBeforeUnmount(() => player.dispose());
  }

  return { theme, uiSoundTheme, uiSoundVolume, play, install };
}
