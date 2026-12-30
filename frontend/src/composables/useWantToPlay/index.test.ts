import { beforeEach, describe, expect, it, vi } from "vitest";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import { useWantToPlay } from ".";

const {
  auth,
  updateUserRomProps,
  syncCachedRom,
  fetchSmartCollections,
  notifyError,
} = vi.hoisted(() => ({
  auth: { user: { id: 1 }, scopes: ["roms.user.write"] },
  updateUserRomProps: vi.fn(),
  syncCachedRom: vi.fn(),
  fetchSmartCollections: vi.fn(),
  notifyError: vi.fn(),
}));

vi.mock("vue-i18n");
vi.mock("@/stores/auth", () => ({ default: () => auth }));
vi.mock("@/stores/collections", () => ({
  default: () => ({ fetchingSmartCollections: false, fetchSmartCollections }),
}));
vi.mock("@/services/api/rom", () => ({
  default: { updateUserRomProps },
}));
vi.mock("@/composables/useRomSync", () => ({
  useRomSync: () => ({ syncCachedRom }),
}));
vi.mock("@/composables/useSnackbar", () => ({
  useSnackbar: () => ({ error: notifyError }),
}));

describe("useWantToPlay", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.user.id = 1;
    auth.scopes = ["roms.user.write"];
    updateUserRomProps.mockResolvedValue({ data: romUserFixture() });
    fetchSmartCollections.mockResolvedValue([]);
  });

  it("adds and removes wishlist membership and refreshes the collection", async () => {
    const game = romFixture({
      id: 5,
      rom_user: romUserFixture({ rom_id: 5, wishlist: false }),
    });
    const syncLocal = vi.fn();
    const { toggle } = useWantToPlay(syncLocal);
    await toggle(game);
    expect(game.rom_user?.wishlist).toBe(true);
    expect(updateUserRomProps).toHaveBeenNthCalledWith(1, {
      romId: 5,
      data: { wishlist: true },
    });
    expect(syncLocal).toHaveBeenNthCalledWith(1, 5, 1, true);
    expect(syncCachedRom).toHaveBeenCalledWith(game);
    expect(fetchSmartCollections).toHaveBeenCalledTimes(1);

    await toggle(game);
    expect(game.rom_user?.wishlist).toBe(false);
    expect(updateUserRomProps).toHaveBeenNthCalledWith(2, {
      romId: 5,
      data: { wishlist: false },
    });
    expect(syncLocal).toHaveBeenNthCalledWith(2, 5, 1, false);
    expect(fetchSmartCollections).toHaveBeenCalledTimes(2);
  });

  it("creates a real user row on the first bookmark for an untouched game", async () => {
    const game = romFixture({
      id: 5,
      rom_user: romUserFixture({ id: -1, user_id: -1, rom_id: -1 }),
    });
    const saved = romUserFixture({ id: 42, rom_id: 5, wishlist: true });
    updateUserRomProps.mockResolvedValueOnce({ data: saved });
    const syncLocal = vi.fn();
    const { canToggle, toggle } = useWantToPlay(syncLocal);
    expect(canToggle(game)).toBe(true);
    await toggle(game);
    expect(game.rom_user).toEqual(saved);
    expect(syncLocal).toHaveBeenLastCalledWith(5, 1, true, saved);
    expect(fetchSmartCollections).toHaveBeenCalledOnce();
    await toggle(game);
    expect(game.rom_user?.wishlist).toBe(false);
    expect(updateUserRomProps).toHaveBeenLastCalledWith({
      romId: 5,
      data: { wishlist: false },
    });
  });

  it("rolls back a rejected write and does not refresh the collection", async () => {
    const game = romFixture({
      rom_user: romUserFixture({ wishlist: true }),
    });
    updateUserRomProps.mockRejectedValueOnce(new Error("offline"));
    const syncLocal = vi.fn();
    await useWantToPlay(syncLocal).toggle(game);
    expect(game.rom_user?.wishlist).toBe(true);
    expect(syncLocal).toHaveBeenLastCalledWith(game.id, 1, true);
    expect(notifyError).toHaveBeenCalledOnce();
    expect(fetchSmartCollections).not.toHaveBeenCalled();
  });

  it("prevents concurrent writes from copies of the same card", async () => {
    const game = romFixture();
    let finish!: () => void;
    updateUserRomProps.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve({ data: romUserFixture({ wishlist: true }) });
      }),
    );
    const { toggle, isPending } = useWantToPlay();
    const write = toggle(game);
    expect(isPending(game.id)).toBe(true);
    await toggle(romFixture());
    expect(updateUserRomProps).toHaveBeenCalledOnce();
    finish();
    await write;
    expect(isPending(game.id)).toBe(false);
  });

  it("does not write another user's state or a read-only account", async () => {
    const game = romFixture();
    const { canToggle, toggle } = useWantToPlay();
    auth.user.id = 2;
    expect(canToggle(game)).toBe(false);
    await toggle(game);
    auth.user.id = 1;
    auth.scopes = [];
    expect(canToggle(game)).toBe(false);
    await toggle(game);
    expect(updateUserRomProps).not.toHaveBeenCalled();
  });

  it("sets a mixed batch, skips already saved games, and refreshes once", async () => {
    const games = [
      romFixture({ id: 1, rom_user: romUserFixture({ wishlist: true }) }),
      romFixture({ id: 2, rom_user: romUserFixture({ wishlist: false }) }),
      romFixture({
        id: 3,
        rom_user: romUserFixture({ id: -1, user_id: -1, rom_id: -1 }),
      }),
    ];
    const saved = romUserFixture({ id: 3, rom_id: 3, wishlist: true });
    updateUserRomProps.mockRejectedValueOnce(new Error("offline"));
    updateUserRomProps.mockResolvedValueOnce({ data: saved });

    const result = await useWantToPlay().setMany(games, true);

    expect(result.map((rom) => rom.id)).toEqual([1, 3]);
    expect(games.map((rom) => rom.rom_user?.wishlist)).toEqual([
      true,
      false,
      true,
    ]);
    expect(games[2]?.rom_user).toEqual(saved);
    expect(updateUserRomProps).toHaveBeenCalledTimes(2);
    expect(fetchSmartCollections).toHaveBeenCalledOnce();
  });

  it("keeps saved membership after a failed collection refresh", async () => {
    const game = romFixture();
    fetchSmartCollections.mockRejectedValueOnce(new Error("offline"));
    await useWantToPlay().toggle(game);
    expect(game.rom_user?.wishlist).toBe(true);
    expect(notifyError).not.toHaveBeenCalled();
  });
});
