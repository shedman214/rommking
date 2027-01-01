import { beforeEach, describe, expect, it, vi } from "vitest";
import cheatCodes from "./cheatCodes";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/services/api", () => ({
  default: { get },
}));

describe("cheatCodes.list", () => {
  beforeEach(() => {
    get.mockClear();
    get.mockResolvedValue({ data: [] });
  });

  it("keeps the normal Vault request options unchanged", async () => {
    await cheatCodes.list(7);
    expect(get).toHaveBeenCalledExactlyOnceWith(
      "/roms/7/cheat-codes",
      undefined,
    );
  });

  it("forwards the player's cancellation signal to the HTTP client", async () => {
    const controller = new AbortController();
    await cheatCodes.list(7, controller.signal);
    expect(get).toHaveBeenCalledExactlyOnceWith("/roms/7/cheat-codes", {
      signal: controller.signal,
    });
  });
});
