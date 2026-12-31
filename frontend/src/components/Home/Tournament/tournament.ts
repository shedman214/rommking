export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 16;
export const MAX_SCORE = 999;

export interface MatchResult {
  matchId: string;
  scores: [number, number];
}

export interface Tournament {
  id: number;
  title: string;
  players: string[];
  results: MatchResult[];
}

export interface Match {
  id: string;
  players: [string | null, string | null];
  ready: boolean;
  resolved: boolean;
  winner: string | null;
  scores: [number, number] | null;
}

export function parsePlayers(text: string): string[] {
  return text
    .split("\n")
    .map((name) => name.trim())
    .filter(Boolean);
}

export function validPlayers(players: string[]): boolean {
  return (
    players.length >= MIN_PLAYERS &&
    players.length <= MAX_PLAYERS &&
    players.every(
      (name) => name === name.trim() && name.length > 0 && name.length <= 40,
    ) &&
    new Set(players.map((name) => name.toLowerCase())).size === players.length
  );
}

function seeds(size: number): number[] {
  let order = [1, 2];
  for (let n = 4; n <= size; n *= 2) {
    order = order.flatMap((seed) => [seed, n + 1 - seed]);
  }
  return order;
}

export function validScores(scores: [number, number]): boolean {
  return (
    scores.every(
      (score) => Number.isInteger(score) && score >= 0 && score <= MAX_SCORE,
    ) && scores[0] !== scores[1]
  );
}

export function buildBracket(tournament: Tournament): Match[][] {
  const size = 2 ** Math.ceil(Math.log2(tournament.players.length));
  let slots = seeds(size).map((seed) => ({
    player: tournament.players[seed - 1] ?? null,
    resolved: true,
  }));
  const rounds: Match[][] = [];

  while (slots.length > 1) {
    const round: Match[] = [];
    for (let i = 0; i < slots.length; i += 2) {
      const first = slots[i]!;
      const second = slots[i + 1]!;
      const id = `${rounds.length}-${i / 2}`;
      const ready = first.resolved && second.resolved;
      const result = tournament.results.find((r) => r.matchId === id);
      const scores =
        ready &&
        first.player &&
        second.player &&
        result &&
        validScores(result.scores)
          ? result.scores
          : null;
      const resolved = ready && (!first.player || !second.player || !!scores);
      const winner = !resolved
        ? null
        : scores
          ? scores[0] > scores[1]
            ? first.player
            : second.player
          : (first.player ?? second.player);
      round.push({
        id,
        players: [first.player, second.player],
        ready: ready && !!first.player && !!second.player,
        resolved,
        winner,
        scores,
      });
    }
    rounds.push(round);
    slots = round.map((match) => ({
      player: match.winner,
      resolved: match.resolved,
    }));
  }
  return rounds;
}

export function recordResult(
  tournament: Tournament,
  matchId: string,
  scores: [number, number],
): Tournament | null {
  if (!validScores(scores)) return null;
  const match = buildBracket(tournament)
    .flat()
    .find((item) => item.id === matchId);
  if (!match?.ready || match.resolved) return null;
  return {
    ...tournament,
    results: [...tournament.results, { matchId, scores: [...scores] }],
  };
}

export function undoResult(tournament: Tournament): Tournament {
  return { ...tournament, results: tournament.results.slice(0, -1) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function readTournaments(value: string): Tournament[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<number>();
    const tournaments: Tournament[] = [];
    for (const item of parsed) {
      if (
        !isRecord(item) ||
        typeof item.id !== "number" ||
        !Number.isSafeInteger(item.id) ||
        item.id < 1 ||
        seen.has(item.id) ||
        typeof item.title !== "string" ||
        !item.title.trim() ||
        item.title.length > 80 ||
        !Array.isArray(item.players) ||
        !item.players.every(
          (name): name is string => typeof name === "string",
        ) ||
        !validPlayers(item.players) ||
        !Array.isArray(item.results)
      ) {
        continue;
      }
      let tournament: Tournament = {
        id: item.id,
        title: item.title,
        players: item.players,
        results: [],
      };
      for (const result of item.results) {
        if (
          !isRecord(result) ||
          typeof result.matchId !== "string" ||
          !Array.isArray(result.scores) ||
          result.scores.length !== 2 ||
          typeof result.scores[0] !== "number" ||
          typeof result.scores[1] !== "number"
        ) {
          break;
        }
        const next = recordResult(tournament, result.matchId, [
          result.scores[0],
          result.scores[1],
        ]);
        if (!next) break;
        tournament = next;
      }
      seen.add(tournament.id);
      tournaments.push(tournament);
    }
    return tournaments;
  } catch {
    return [];
  }
}
