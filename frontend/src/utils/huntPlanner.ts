// rommking: Achievement Hunt Planner — sorting, goals and the "pick for me".
import type { HuntGame } from "@/__generated__";

export type HuntTarget = "beat" | "master";
export interface HuntGoal {
  rom_id: number;
  target: HuntTarget;
}
export type HuntList = "almost" | "beaten" | "cold" | "new";

export const GOALS_MAX = 6;
const BEATEN = new Set(["beaten-softcore", "beaten-hardcore"]);
const MASTERED = new Set(["completed", "mastered"]);

export function percent(game: HuntGame): number {
  if (!game.achievements) return 0;
  return Math.min(100, Math.round((game.earned / game.achievements) * 100));
}

export function isMastered(game: HuntGame): boolean {
  return (
    MASTERED.has(game.award ?? "") ||
    (game.achievements > 0 && game.earned >= game.achievements)
  );
}

export function isBeaten(game: HuntGame): boolean {
  return BEATEN.has(game.award ?? "") || isMastered(game);
}

export function pointsLeft(game: HuntGame): number | null {
  if (game.points_total == null) return null;
  return Math.max(0, game.points_total - (game.points_earned ?? 0));
}

const unfinished = (games: HuntGame[]) =>
  games.filter((g) => !isMastered(g) && g.achievements > 0);

/** Started sets closest to mastery first. */
export function almostThere(games: HuntGame[]): HuntGame[] {
  return unfinished(games).sort(
    (a, b) =>
      percent(b) - percent(a) ||
      a.achievements - a.earned - (b.achievements - b.earned) ||
      a.name.localeCompare(b.name),
  );
}

/** Beaten but not mastered, the fewest achievements left first. */
export function beatenNotMastered(games: HuntGame[]): HuntGame[] {
  return unfinished(games)
    .filter((g) => BEATEN.has(g.award ?? ""))
    .sort(
      (a, b) =>
        a.achievements - a.earned - (b.achievements - b.earned) ||
        a.name.localeCompare(b.name),
    );
}

/** Started sets with the oldest last unlock first: hunts that went cold. */
export function goneCold(games: HuntGame[]): HuntGame[] {
  return unfinished(games).sort(
    (a, b) =>
      (a.last_unlock ?? "").localeCompare(b.last_unlock ?? "") ||
      a.name.localeCompare(b.name),
  );
}

export function parseGoals(raw: string | null | undefined): HuntGoal[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const seen = new Set<number>();
    const goals: HuntGoal[] = [];
    for (const item of data) {
      const id = (item as { rom_id?: unknown })?.rom_id;
      const target = (item as { target?: unknown })?.target;
      if (typeof id !== "number" || seen.has(id)) continue;
      seen.add(id);
      goals.push({ rom_id: id, target: target === "beat" ? "beat" : "master" });
    }
    return goals.slice(0, GOALS_MAX);
  } catch {
    return [];
  }
}

export function serializeGoals(goals: HuntGoal[]): string {
  return goals.length ? JSON.stringify(goals.slice(0, GOALS_MAX)) : "";
}

export function goalReached(goal: HuntGoal, game: HuntGame): boolean {
  return goal.target === "beat" ? isBeaten(game) : isMastered(game);
}

/**
 * One suggestion: a started set at least half done, else a Want to play set,
 * else any unstarted set. Goals already pinned are skipped.
 */
export function pickNext(
  started: HuntGame[],
  notStarted: HuntGame[],
  goals: HuntGoal[],
  random: () => number = Math.random,
  avoid?: number,
): HuntGame | null {
  const pinned = new Set(goals.map((g) => g.rom_id));
  const free = (list: HuntGame[]) =>
    list.filter((g) => !pinned.has(g.rom_id) && g.rom_id !== avoid);
  const pools = [
    free(almostThere(started)).filter((g) => percent(g) >= 50),
    free(notStarted).filter((g) => g.want_to_play),
    free(almostThere(started)),
    free(notStarted),
  ];
  const pool = pools.find((p) => p.length);
  if (!pool) {
    // The only candidate is the one on screen: show it again.
    return avoid === undefined
      ? null
      : pickNext(started, notStarted, goals, random);
  }
  return pool[Math.floor(random() * pool.length)] ?? null;
}
