import type { EarnedAchievement, PlaySessionSchema } from "@/__generated__";

export type Goal = "achievements" | "completion" | "minutes";
export type Target = "game" | "franchise" | "collection";
export interface ChallengeRules {
  name: string;
  target: Target;
  selection: string;
  goal: Goal;
  amount: number;
  days: 7 | 30;
}
export interface Challenge extends ChallengeRules {
  id: string;
  start: number;
  romIds: number[];
  finished: number[];
}

export const MAX_GAMES = 100;
export const MAX_CHALLENGES = 20;
const DAY = 86_400_000;

export function rules(value: unknown): ChallengeRules | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<ChallengeRules>;
  if (
    typeof v.name !== "string" ||
    !v.name.trim() ||
    v.name.length > 80 ||
    typeof v.selection !== "string" ||
    !v.selection.trim() ||
    v.selection.length > 200 ||
    (v.target !== "game" &&
      v.target !== "franchise" &&
      v.target !== "collection") ||
    (v.target === "game" && !/^[1-9][0-9]{0,9}$/.test(v.selection)) ||
    (v.goal !== "achievements" &&
      v.goal !== "completion" &&
      v.goal !== "minutes") ||
    typeof v.amount !== "number" ||
    !Number.isInteger(v.amount) ||
    v.amount < 1 ||
    v.amount > (v.goal === "completion" ? MAX_GAMES : 10000) ||
    (v.days !== 7 && v.days !== 30)
  )
    return null;
  return {
    name: v.name.trim(),
    target: v.target,
    selection: v.selection,
    goal: v.goal,
    amount: v.amount,
    days: v.days,
  };
}

export function parseRules(code: string): ChallengeRules | null {
  if (code.length > 2048) return null;
  try {
    return rules(JSON.parse(code));
  } catch {
    return null;
  }
}

export function readChallenge(value: unknown): Challenge | null {
  const template = rules(value);
  if (!template) return null;
  const v = value as Partial<Challenge>;
  const ids = (items: unknown): items is number[] =>
    Array.isArray(items) &&
    items.length <= MAX_GAMES &&
    items.every((id) => Number.isSafeInteger(id) && id > 0) &&
    new Set(items).size === items.length;
  if (
    typeof v.id !== "string" ||
    !/^[a-z0-9-]{1,64}$/.test(v.id) ||
    typeof v.start !== "number" ||
    !Number.isSafeInteger(v.start) ||
    v.start < 0 ||
    v.start > Date.now() ||
    !ids(v.romIds) ||
    !v.romIds.length ||
    !ids(v.finished) ||
    v.finished.some((id) => !v.romIds?.includes(id))
  )
    return null;
  return {
    ...template,
    id: v.id,
    start: v.start,
    romIds: v.romIds,
    finished: v.finished,
  };
}

export function deadline(challenge: Challenge): number {
  return challenge.start + challenge.days * DAY;
}

function timestamp(date: string): number {
  // RetroAchievements can send UTC timestamps without an explicit offset.
  const utc = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(date)
    ? `${date.replace(" ", "T")}Z`
    : date;
  return Date.parse(utc);
}

export function inWindow(date: string, challenge: Challenge, now: number) {
  const time = timestamp(date);
  return (
    Number.isFinite(time) &&
    time >= challenge.start &&
    time <= now &&
    time < deadline(challenge)
  );
}

export function achievementCount(
  earned: readonly EarnedAchievement[],
  challenge: Challenge,
  now: number,
): number {
  const ids = new Set<number>();
  for (const item of earned) {
    if (!item.ra_id) continue;
    const dates = [item.date, item.date_hardcore]
      .filter(
        (date): date is string => !!date && Number.isFinite(timestamp(date)),
      )
      .sort((a, b) => timestamp(a) - timestamp(b));
    if (dates[0] && inWindow(dates[0], challenge, now)) ids.add(item.ra_id);
  }
  return ids.size;
}

export function playMinutes(
  sessions: readonly PlaySessionSchema[],
  challenge: Challenge,
  visible: ReadonlySet<number>,
  now: number,
): number {
  let ms = 0;
  const seen = new Set<number>();
  for (const session of sessions) {
    if (
      session.rom_id === null ||
      !visible.has(session.rom_id) ||
      seen.has(session.id) ||
      !inWindow(session.start_time, challenge, now)
    )
      continue;
    seen.add(session.id);
    const end = Math.min(timestamp(session.end_time), deadline(challenge), now);
    const elapsed = end - timestamp(session.start_time);
    if (Number.isFinite(elapsed))
      ms += Math.max(0, Math.min(elapsed, session.duration_ms));
  }
  return Math.floor(ms / 60_000);
}
