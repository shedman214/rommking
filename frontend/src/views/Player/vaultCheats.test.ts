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
    expect(list).toHaveBeenCalledExactlyOnceWith(23);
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
    expect(list).toHaveBeenNthCalledWith(1, 23);
    expect(list).toHaveBeenNthCalledWith(2, 24);
  });

  it("falls back to an empty list if the vault lookup fails", async () => {
    list.mockRejectedValue(new Error("Vault unavailable"));

    expect(await vaultCheatsForPlayer(23)).toEqual([]);
    expect(list).toHaveBeenCalledExactlyOnceWith(23);
    expect(shared).not.toHaveBeenCalled();
  });
});
