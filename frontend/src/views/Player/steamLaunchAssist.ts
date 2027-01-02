export const STEAM_START_HINT_DELAY_MS = 4000;

/** A delayed hint is a fallback, not a claim that the audio context is blocked. */
export function shouldShowSteamStartHint({
  started,
  activated,
  autoplayPolicy,
}: {
  started: boolean;
  activated: boolean;
  autoplayPolicy?: string | undefined;
}): boolean {
  if (activated || autoplayPolicy === "allowed") return false;
  return autoplayPolicy === "disallowed" || !started;
}
