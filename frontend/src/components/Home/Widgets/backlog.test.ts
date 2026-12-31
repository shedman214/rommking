import { beforeEach, describe, expect, it, vi } from "vitest";
import { romFixture, romUserFixture } from "@/utils/rom.fixtures";
import {
  BACKLOG_LIMIT,
  backlogStatus,
  backlogWeek,
  formatHours,
  loadBacklog,
  loadWishlist,
  moveBacklog,
  nextBacklogGame,
  readBacklog,
  storyHours,
} from "./backlog";

const { getRoms } = vi.hoisted(() => ({ getRoms: vi.fn() }));
vi.mock("@/services/api/rom", () => ({
  default: { getRoms },
  hasVerifiedRetroAchievements: (rom: { ra_id: number | null }) =>
    rom.ra_id !== null,
}));
vi.mock("@/composables/useWantToPlay", () => ({
  isRomUserForAccount: (user: { user_id: number }, account: number) =>
    user.user_id === account,
}));

beforeEach(() => getRoms.mockReset());

function game(id = 1, overrides: Parameters<typeof romFixture>[0] = {}) {
  return romFixture({
    id,
    has_file_on_disk: true,
    rom_user: romUserFixture({ rom_id: id, user_id: 1, wishlist: true }),
    ...overrides,
  });
}

describe("backlog planner", () => {
  it("deduplicates and bounds stored IDs, and rejects malformed entries", () => {
    expect(
      readBacklog([
        null,
        { id: 0 },
        { id: "1" },
        { id: 1, week: "bad" },
        { id: 1 },
        { id: 2, week: "2026-12-28" },
      ]),
    ).toEqual([
      { id: 1, week: null },
      { id: 2, week: "2026-12-28" },
    ]);
    expect(
      readBacklog(Array.from({ length: 60 }, (_, i) => ({ id: i + 1 }))),
    ).toHaveLength(BACKLOG_LIMIT);
    expect(readBacklog({ id: 1 })).toEqual([]);
  });

  it("starts weeks on Monday UTC", () => {
    expect(backlogWeek(new Date("2027-01-03T23:59:59Z"))).toBe("2026-12-28");
    expect(backlogWeek(new Date("2027-01-04T00:00:00Z"))).toBe("2027-01-04");
  });

  it("moves visible entries past inaccessible entries without losing weekly choices", () => {
    const entries = readBacklog([
      { id: 1, week: "2026-12-28" },
      { id: 2 },
      { id: 3 },
    ]);
    expect(moveBacklog(entries, 3, -1, [1, 3])).toEqual([
      entries[2],
      entries[1],
      entries[0],
    ]);
    expect(moveBacklog(entries, 1, -1, [1, 3])).toBe(entries);
  });

  it("loads exact IDs in priority order and excludes hidden, missing and foreign-user rows", async () => {
    getRoms.mockResolvedValue({
      data: {
        items: [
          game(3),
          game(2, { missing_from_fs: true }),
          game(1),
          game(4, { rom_user: romUserFixture({ user_id: 2 }) }),
          game(5, { rom_user: romUserFixture({ hidden: true }) }),
          game(9),
        ],
      },
    });
    const entries = readBacklog([1, 2, 3, 4, 5].map((id) => ({ id })));
    const signal = new AbortController().signal;
    const games = await loadBacklog(entries, 1, signal);
    expect(games.map((rom) => rom.id)).toEqual([1, 3]);
    expect(getRoms).toHaveBeenCalledWith(
      expect.objectContaining({ romIds: [1, 2, 3, 4, 5], signal }),
    );
    await loadBacklog([], 1, signal);
    expect(getRoms).toHaveBeenCalledTimes(1);
  });

  it("pages the actual wishlist and applies verified achievement filtering", async () => {
    getRoms.mockResolvedValue({
      data: {
        total: 20,
        items: [
          game(1, { ra_id: 10 }),
          game(2),
          game(3, { ra_id: 11, rom_user: romUserFixture({ wishlist: false }) }),
        ],
      },
    });
    const result = await loadWishlist(
      1,
      "Mario",
      true,
      12,
      new AbortController().signal,
    );
    expect(getRoms).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedStatuses: ["wishlist"],
        filterVerified: true,
        filterRA: true,
        searchTerm: "Mario",
        offset: 12,
      }),
    );
    expect(result.items.map((rom) => rom.id)).toEqual([1]);
    expect(result.total).toBe(20);
  });

  it("uses real completion and progress and never picks completed or retired games", () => {
    const finished = game(1, {
      rom_user: romUserFixture({ status: "finished" }),
    });
    const retired = game(2, {
      rom_user: romUserFixture({ status: "retired" }),
    });
    const started = game(3, { rom_user: romUserFixture({ completion: 10 }) });
    expect(backlogStatus(finished)).toBe("rom.status-finished");
    expect(backlogStatus(started)).toBe("home.backlog-in-progress");
    expect(backlogStatus(game())).toBe("home.backlog-planned");
    expect(nextBacklogGame([finished, retired, started])).toBe(started);
    expect(nextBacklogGame([finished, retired])).toBeNull();
  });

  it("interprets HLTB seconds without making up unknown estimates", () => {
    expect(storyHours(game(1, { hltb_metadata: { main_story: 5400 } }))).toBe(
      1.5,
    );
    expect(storyHours(game())).toBeNull();
    expect(
      storyHours(game(1, { hltb_metadata: { main_story: 0 } })),
    ).toBeNull();
  });
});

describe("formatHours", () => {
  // RomKing locale ids use an underscore, which Intl rejects as-is.
  it("formats hours for RomKing's locale ids", () => {
    expect(formatHours(12.345, "en_US")).toBe("12.3");
    expect(formatHours(12.345, "de_DE")).toBe("12,3");
    expect(formatHours(8, "fr_FR")).toBe("8");
  });
});
