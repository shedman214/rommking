// usePlayerExit: how a player view hands the tab back to the app. Cross-origin
// isolation outlives every SPA navigation after it and blocks the third-party
// images the app embeds elsewhere, and a runtime cannot always be injected
// twice, so a bound document is replaced rather than navigated away from.
import { ref, type Ref } from "vue";
import { useRouter, type RouteLocationNormalized } from "vue-router";
import { leaveFullscreen } from "@/utils/playerFullscreen";

export function usePlayerExit(
  /** True once the view injected a runtime the document cannot take twice. */
  runtimeBound: () => boolean = () => false,
  /**
   * Work the departing document still owes, awaited before it is replaced.
   * A replaced document never finishes the navigation, so the guards below
   * never run.
   */
  settle: () => Promise<void> | void = () => undefined,
): {
  /** True once an exit is replacing the document, so an unload prompt can stand down. */
  departing: Ref<boolean>;
  /** Go to `path` in place of the player, so Back never re-enters it. */
  leave: (path: string) => void;
  /** Close an external launcher window, or return to the app if denied. */
  close: (fallbackPath: string) => Promise<void>;
  /** `onBeforeRouteLeave` guard: lets a departure through unless bound. */
  guard: (to: Pick<RouteLocationNormalized, "fullPath">) => Promise<boolean>;
  /** Settle, then reload the player into a fresh document; `prepare` runs in between. */
  reload: (prepare: () => void) => Promise<void>;
} {
  const router = useRouter();
  const departing = ref(false);

  function documentBound(): boolean {
    return window.crossOriginIsolated || runtimeBound();
  }

  async function departDocument(go: () => void): Promise<void> {
    departing.value = true;
    try {
      await settle();
    } catch (error) {
      // The document goes either way; stranding the user in the player is worse.
      console.error("Player exit settle failed", error);
    }
    await leaveFullscreen();
    go();
  }

  function replaceDocument(path: string): Promise<void> {
    return departDocument(() => window.location.replace(path));
  }

  function reload(prepare: () => void): Promise<void> {
    return departDocument(() => {
      prepare();
      window.location.reload();
    });
  }

  function leave(path: string): void {
    if (documentBound()) void replaceDocument(path);
    else void router.replace(path);
  }

  async function close(fallbackPath: string): Promise<void> {
    if (departing.value) return;
    await departDocument(() => {
      try {
        window.close();
      } catch {
        // Browsers can refuse to close a window they did not open by script.
      }
      window.setTimeout(() => {
        if (!window.closed) window.location.replace(fallbackPath);
      }, 150);
    });
  }

  async function guard(
    to: Pick<RouteLocationNormalized, "fullPath">,
  ): Promise<boolean> {
    if (!documentBound()) return true;
    await replaceDocument(to.fullPath);
    // Aborting would have the router undo a Back with a forward traversal,
    // which cancels the replace and strands the user in the player.
    return new Promise<boolean>(() => {});
  }

  return { departing, leave, close, guard, reload };
}
