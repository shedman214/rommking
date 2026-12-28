// rommking: whether a game is a ROM hack, from its release types (a "(Hack)"
// or GoodTools "[h]" file name tag, or set by hand in Edit › Release type).
import type { ReleaseType } from "@/__generated__";

export const HACK: ReleaseType = "hack";

/** Whether a game is a ROM hack. */
export function isRomHack(rom: { release_types?: string[] | null }): boolean {
  return (rom.release_types ?? []).includes(HACK);
}
