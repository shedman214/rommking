import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SimpleRom } from "@/stores/roms";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import { DISCOVERY_LIMIT, loadDiscoveryRoms } from "./gameDiscovery";

const { getRoms } = vi.hoisted(() => ({ getRoms: vi.fn() }));
vi.mock("@/services/api/rom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/api/rom")>();
  return { ...actual, default: { getRoms } };
});

function game(id: number, overrides: Partial<SimpleRom> = {}): SimpleRom {
  return romFixture({ id, has_file_on_disk: true, ...overrides });
}

const achievement = {
  ra_id: 1,
  title: "First",
  description: null,
  points: 5,
  num_awarded: null,
  num_awarded_hardcore: null,
  badge_id: null,
  badge_url_lock: null,
  badge_path_lock: null,
  badge_url: null,
  badge_path: null,
  display_order: null,
  type: null,
};

describe("Game Discovery", () => {
  beforeEach(() => {
    getRoms.mockReset();
  });

  it("asks for highly rated unplayed games and caps the row", async () => {
    const signal = new AbortController().signal;
    const games = Array.from({ length: 12 }, (_, i) => game(i + 1));
    getRoms.mockResolvedValue({
      data: {
        items: [
          game(99, { has_file_on_disk: false }),
          game(98, {
            rom_user: romUserFixture({ last_played: "2026-12-01" }),
          }),
          ...games,
        ],
      },
    });

    expect(await loadDiscoveryRoms("hidden-gems", signal)).toEqual(
      games.slice(0, DISCOVERY_LIMIT),
    );
    expect(getRoms).toHaveBeenCalledWith(
      expect.objectContaining({
        filterPlayables: true,
        filterMissing: false,
        filterLastPlayed: false,
        averageRatingMin: 80,
        orderBy: "average_rating",
        orderDir: "desc",
        signal,
      }),
    );
  });

  it("only shows favorites played at least 30 days ago", async () => {
    const old = game(1, {
      rom_user: romUserFixture({ last_played: "2026-10-01" }),
    });
    getRoms.mockResolvedValue({
      data: {
        items: [
          old,
          game(2, {
            rom_user: romUserFixture({ last_played: "2026-12-28" }),
          }),
          game(3),
        ],
      },
    });

    expect(
      await loadDiscoveryRoms(
        "forgotten-favorites",
        new AbortController().signal,
        Date.UTC(2026, 11, 31),
      ),
    ).toEqual([old]);
    expect(getRoms).toHaveBeenCalledWith(
      expect.objectContaining({
        filterFavorites: true,
        filterLastPlayed: true,
        orderBy: "last_played",
        orderDir: "asc",
      }),
    );
  });

  it("requires the actual RA hash and a nonempty achievement set", async () => {
    const verified = game(1, {
      ra_id: 1,
      merged_ra_metadata: { hash_match: true, achievements: [achievement] },
    });
    getRoms
      .mockResolvedValueOnce({ data: { total: 3 } })
      .mockResolvedValueOnce({
        data: {
          items: [
            verified,
            game(2, {
              ra_id: 2,
              merged_ra_metadata: {
                hash_match: false,
                achievements: [achievement],
              },
            }),
            game(3, {
              ra_id: 3,
              merged_ra_metadata: { hash_match: true, achievements: [] },
            }),
          ],
        },
      });

    expect(
      await loadDiscoveryRoms("ra-discovery", new AbortController().signal),
    ).toEqual([verified]);
    expect(getRoms).toHaveBeenCalledTimes(2);
    expect(getRoms).toHaveBeenLastCalledWith(
      expect.objectContaining({
        filterRA: true,
        filterVerified: true,
        withTotal: false,
      }),
    );
  });

  it("samples only available ROM hacks and deduplicates ids", async () => {
    const hack = game(1, { release_types: ["hack"] });
    getRoms
      .mockResolvedValueOnce({ data: { total: 3 } })
      .mockResolvedValueOnce({
        data: {
          items: [
            hack,
            hack,
            game(2),
            game(3, { release_types: ["hack"], missing_from_fs: true }),
          ],
        },
      });

    expect(
      await loadDiscoveryRoms("random-hacks", new AbortController().signal),
    ).toEqual([hack]);
    expect(getRoms).toHaveBeenCalledWith(
      expect.objectContaining({ selectedReleaseTypes: ["hack"] }),
    );
  });

  it("does not request another page after cancellation", async () => {
    const controller = new AbortController();
    getRoms.mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve({ data: { total: 100 } });
    });

    await expect(
      loadDiscoveryRoms("random-hacks", controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(getRoms).toHaveBeenCalledTimes(1);
  });

  it("does not request a page when there are no matching games", async () => {
    getRoms.mockResolvedValueOnce({ data: { total: 0 } });
    expect(
      await loadDiscoveryRoms("random-hacks", new AbortController().signal),
    ).toEqual([]);
    expect(getRoms).toHaveBeenCalledTimes(1);
  });
});
