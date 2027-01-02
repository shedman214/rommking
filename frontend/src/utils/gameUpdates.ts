import type { GameUpdate } from "@/services/api/gameUpdates";

/**
 * Storage key for the newest update a player has been shown for a game.
 * Used with `userStorage`, which keeps it separate per signed-in player.
 */
export function seenUpdateKey(romId: number): string {
  return `romking:game-update-seen:${romId}`;
}

/**
 * The update to announce when a player opens a game, or null.
 *
 * A player who already saw an older update hears about the newer one. A
 * player with nothing stored hears about it only if they played the game
 * before it came out: someone opening the game for the first time gets the
 * current version anyway, so there is nothing to announce.
 */
export function updateToAnnounce(
  updates: GameUpdate[],
  seenId: number | null,
  lastPlayed: string | null | undefined,
): GameUpdate | null {
  const latest = newestUpdate(updates);
  if (!latest) return null;
  if (seenId != null) return latest.id > seenId ? latest : null;
  if (!lastPlayed) return null;
  return Date.parse(lastPlayed) < Date.parse(latest.created_at) ? latest : null;
}

export function newestUpdate(updates: GameUpdate[]): GameUpdate | null {
  return updates.reduce<GameUpdate | null>((best, item) => {
    if (!best) return item;
    if (item.released_on !== best.released_on)
      return item.released_on > best.released_on ? item : best;
    return item.id > best.id ? item : best;
  }, null);
}

/** Splits pasted release notes into one change per line, dropping bullets. */
export function parseNotes(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
}
