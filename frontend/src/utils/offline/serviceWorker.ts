// rommking: registers the offline service worker (src/sw.ts) and talks to it.
import { SW_MESSAGES } from "./swPolicy";

/** Whether this browser can keep games for offline play at all. */
export function offlineSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "caches" in window
  );
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registers the worker once; the dev server has none unless DEV_PWA is set. */
export function registerOfflineWorker(): Promise<ServiceWorkerRegistration | null> {
  if (registration) return registration;
  if (!offlineSupported() || import.meta.env.DEV) {
    registration = Promise.resolve(null);
    return registration;
  }
  registration = navigator.serviceWorker
    .register("/sw.js", { scope: "/" })
    .catch((error: unknown) => {
      console.error("[offline] Service worker registration failed", error);
      return null;
    });
  return registration;
}

/** Resolves once a worker controls this page, or false when none will. */
export async function workerControlling(timeoutMs = 10_000): Promise<boolean> {
  if (!offlineSupported()) return false;
  if (navigator.serviceWorker.controller) return true;
  if (!(await registerOfflineWorker())) return false;
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        clearTimeout(timer);
        resolve(true);
      },
      { once: true },
    );
    void navigator.serviceWorker.ready.then(() => {
      if (navigator.serviceWorker.controller) {
        clearTimeout(timer);
        resolve(true);
      }
    });
  });
}

function post(type: string): void {
  navigator.serviceWorker?.controller?.postMessage({ type });
}

/** Tells the worker the set of downloaded games changed. */
export function refreshOfflineWorker(): void {
  post(SW_MESSAGES.refresh);
}

/**
 * Tells the worker the downloads changed and waits until it has kept the app's
 * bundles, so a game called ready also opens with no connection.
 *
 * Args:
 *   timeoutMs: Gives up waiting after this long (a slow phone, an old worker).
 */
export function refreshOfflineWorkerAndWait(
  timeoutMs = 180_000,
): Promise<void> {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) return Promise.resolve();
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(resolve, timeoutMs);
    channel.port1.onmessage = () => {
      clearTimeout(timer);
      resolve();
    };
    controller.postMessage({ type: SW_MESSAGES.refresh }, [channel.port2]);
  });
}

/** Forgets the kept API answers, so the next account sees none of them. */
export function clearOfflineApiAnswers(): void {
  post(SW_MESSAGES.clearApi);
}
