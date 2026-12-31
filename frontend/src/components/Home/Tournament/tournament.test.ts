import { describe, expect, it } from "vitest";
import {
  buildBracket,
  parsePlayers,
  readTournaments,
  recordResult,
  type Tournament,
  undoResult,
  validPlayers,
} from "./tournament";

function fixture(count: number): Tournament {
  return {
    id: 1,
    title: "Game night",
    players: Array.from({ length: count }, (_, i) => `Player ${i + 1}`),
    results: [],
  };
}

describe("tournament", () => {
  it("validates names after trimming and rejects duplicates or invalid sizes", () => {
    expect(parsePlayers(" Alice \n\n Bob \r\n")).toEqual(["Alice", "Bob"]);
    expect(validPlayers(["Alice", "alice"])).toBe(false);
    expect(validPlayers(["Alice"])).toBe(false);
    expect(validPlayers(fixture(17).players)).toBe(false);
    expect(validPlayers(fixture(16).players)).toBe(true);
  });

  it.each(Array.from({ length: 15 }, (_, i) => i + 2))(
    "advances through a %i player bracket with no dead ends",
    (count) => {
      let tournament = fixture(count);
      for (let i = 0; i < count - 1; i++) {
        const pending = buildBracket(tournament)
          .flat()
          .find((match) => match.ready && !match.resolved);
        expect(pending).toBeDefined();
        tournament = recordResult(tournament, pending!.id, [3, 1])!;
        expect(tournament).not.toBeNull();
      }

      const rounds = buildBracket(tournament);
      expect(rounds.at(-1)?.[0]?.winner).toBe("Player 1");
      expect(rounds.flat().every((match) => match.resolved)).toBe(true);
      expect(tournament.results).toHaveLength(count - 1);
    },
  );

  it("does not allow ties, invalid scores, early matches or overwrites", () => {
    const tournament = fixture(4);
    expect(recordResult(tournament, "0-0", [1, 1])).toBeNull();
    expect(recordResult(tournament, "0-0", [-1, 2])).toBeNull();
    expect(recordResult(tournament, "0-0", [1.5, 2])).toBeNull();
    expect(recordResult(tournament, "0-0", [1000, 2])).toBeNull();
    expect(recordResult(tournament, "1-0", [1, 2])).toBeNull();
    const next = recordResult(tournament, "0-0", [1, 2])!;
    expect(recordResult(next, "0-0", [2, 1])).toBeNull();
  });

  it("undoes the last result and reopens the final", () => {
    let tournament = fixture(3);
    tournament = recordResult(tournament, "0-1", [2, 0])!;
    tournament = recordResult(tournament, "1-0", [3, 1])!;
    expect(buildBracket(tournament).at(-1)?.[0]?.winner).toBe("Player 1");

    const undone = undoResult(tournament);
    const final = buildBracket(undone).at(-1)?.[0];
    expect(final).toMatchObject({ ready: true, resolved: false, winner: null });
    expect(undone.results).toHaveLength(1);
  });

  it("restores valid results and ignores malformed records", () => {
    const tournament = recordResult(fixture(4), "0-0", [3, 1])!;
    expect(readTournaments(JSON.stringify([tournament]))).toEqual([tournament]);
    expect(readTournaments("{invalid")).toEqual([]);
    expect(readTournaments(JSON.stringify([{}, tournament]))).toEqual([
      tournament,
    ]);
    const invalid = {
      ...tournament,
      results: [...tournament.results, { matchId: "1-0", scores: [3, 0] }],
    };
    expect(readTournaments(JSON.stringify([invalid]))).toEqual([tournament]);
  });
});
