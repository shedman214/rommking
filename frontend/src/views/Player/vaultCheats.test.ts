import { beforeEach, describe, expect, it, vi } from "vitest";
import { vaultCheatsForPlayer } from "./vaultCheats";

const { list, shared } = vi.hoisted(() => ({
  list: vi.fn(),
  shared: vi.fn(),
}));

vi.mock("@/services/api/cheatCodes", () => ({
  default: { list, shared },
}));

describe("vaultCheatsForPlayer", () => {
  beforeEach(() => {
    list.mockReset();
    shared.mockReset();
  });

  it("does not request cheats without a game", async () => {
    expect(await vaultCheatsForPlayer(undefined)).toEqual([]);
    expect(list).not.toHaveBeenCalled();
    expect(shared).not.toHaveBeenCalled();
  });

  it("loads only the current game's personal vault for the emulator", async () => {
    list.mockResolvedValue({
      data: [
        {
          title: "Example A",
          code: "01234567\n89ABCDEF",
          favorite: false,
          description: "An example description.",
          buttons: "L+R",
        },
        {
          title: "Example B",
          code: "00112233",
          favorite: true,
          description: null,
          buttons: null,
        },
        { title: "Source", code: "https://example.com/codes" },
        { title: "Blank", code: " \n " },
      ],
    });

    expect(await vaultCheatsForPlayer(23)).toEqual([
      ["★ Example B", "00112233"],
      ["Example A", "01234567+89ABCDEF"],
    ]);
    expect(list).toHaveBeenCalledExactlyOnceWith(23, expect.any(AbortSignal));
    expect(shared).not.toHaveBeenCalled();
  });

  it("does not reuse cheats from a different game", async () => {
    list
      .mockResolvedValueOnce({
        data: [{ title: "Example", code: "00112233" }],
      })
      .mockResolvedValueOnce({ data: [] });

    expect(await vaultCheatsForPlayer(23)).toEqual([["Example", "00112233"]]);
    expect(await vaultCheatsForPlayer(24)).toEqual([]);
    expect(list).toHaveBeenNthCalledWith(1, 23, expect.any(AbortSignal));
    expect(list).toHaveBeenNthCalledWith(2, 24, expect.any(AbortSignal));
  });

  it("falls back to an empty list if the vault lookup fails", async () => {
    list.mockRejectedValue(new Error("Vault unavailable"));

    expect(await vaultCheatsForPlayer(23)).toEqual([]);
    expect(list).toHaveBeenCalledExactlyOnceWith(23, expect.any(AbortSignal));
    expect(shared).not.toHaveBeenCalled();
  });

  it("cancels a slow preload and returns an empty list after three seconds", async () => {
    vi.useFakeTimers();
    try {
      let finish = () => {};
      list.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () =>
              resolve({ data: [{ title: "Late", code: "00112233" }] });
          }),
      );
      const settled = vi.fn();
      const result = vaultCheatsForPlayer(23);
      const signal = list.mock.calls[0]?.[1] as AbortSignal;
      void result.then(settled);

      await vi.advanceTimersByTimeAsync(2999);
      expect(settled).not.toHaveBeenCalled();
      expect(signal.aborted).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(await result).toEqual([]);
      expect(signal.aborted).toBe(true);

      // A late response cannot populate the next game's cheat menu.
      finish();
      list.mockResolvedValueOnce({ data: [] });
      expect(await vaultCheatsForPlayer(24)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears the deadline after a successful lookup", async () => {
    vi.useFakeTimers();
    try {
      list.mockResolvedValue({
        data: [{ title: "Example", code: "00112233" }],
      });
      expect(await vaultCheatsForPlayer(23)).toEqual([["Example", "00112233"]]);
      const signal = list.mock.calls[0]?.[1] as AbortSignal;
      await vi.advanceTimersByTimeAsync(3000);
      expect(signal.aborted).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
