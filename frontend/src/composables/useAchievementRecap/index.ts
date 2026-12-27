// useAchievementRecap (rommking): "you unlocked N achievements this session".
//
// When a stream starts, the player's live RetroAchievements progress for the
// game is noted in this tab. Back on the game page the progress is read again
// and anything new is announced once, with the achievement names. The
// emulators already pop up each unlock inside the stream; this is the recap
// after it. RetroAchievements can take a minute to report an unlock, so the
// game page looks twice before giving up.
import api from "@/services/api";

interface LiveProgress {
  available: boolean;
  earned: { ra_id: number }[];
}

interface Snapshot {
  at: number;
  earned: number[];
}

export interface RecapAchievement {
  ra_id: number | null;
  title: string | null;
}

const KEY = (romId: number) => `romking:ra-recap:${romId}`;
// A stream older than this is not "this session" any more.
const MAX_AGE_MS = 12 * 60 * 60 * 1000;
export const RECHECK_DELAY_MS = 45_000;

async function liveEarned(romId: number): Promise<number[] | null> {
  try {
    const { data } = await api.get<LiveProgress>(
      `/roms/${romId}/achievements/live`,
    );
    return data.available ? data.earned.map((e) => e.ra_id) : null;
  } catch {
    return null;
  }
}

function read(romId: number): Snapshot | null {
  try {
    const raw = sessionStorage.getItem(KEY(romId));
    const snap = raw ? (JSON.parse(raw) as Snapshot) : null;
    if (!snap || !Array.isArray(snap.earned)) return null;
    if (Date.now() - snap.at > MAX_AGE_MS) {
      sessionStorage.removeItem(KEY(romId));
      return null;
    }
    return snap;
  } catch {
    return null;
  }
}

function forget(romId: number): void {
  try {
    sessionStorage.removeItem(KEY(romId));
  } catch {
    // Storage blocked: nothing was kept.
  }
}

/** Note the player's progress as a stream of this game starts. */
export async function noteStreamStart(romId: number): Promise<void> {
  const earned = await liveEarned(romId);
  if (!earned) return;
  try {
    sessionStorage.setItem(
      KEY(romId),
      JSON.stringify({ at: Date.now(), earned } satisfies Snapshot),
    );
  } catch {
    // Storage blocked: no recap for this stream.
  }
}

/**
 * The achievements unlocked since the stream started, or null when there is
 * no stream to recap (or nothing new after the second look).
 */
export async function takeRecap(
  romId: number,
  achievements: RecapAchievement[],
  wait: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<RecapAchievement[] | null> {
  const snap = read(romId);
  if (!snap) return null;
  const before = new Set(snap.earned);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) await wait(RECHECK_DELAY_MS);
    // The player may have started another stream of it meanwhile.
    if (read(romId)?.at !== snap.at) return null;
    const now = await liveEarned(romId);
    if (!now) continue;
    const fresh = now.filter((id) => !before.has(id));
    if (fresh.length) {
      forget(romId);
      return fresh.map(
        (id) =>
          achievements.find((a) => a.ra_id === id) ?? {
            ra_id: id,
            title: null,
          },
      );
    }
  }
  forget(romId);
  return null;
}
