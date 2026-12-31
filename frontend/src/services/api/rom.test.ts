import { beforeEach, describe, expect, it, vi } from "vitest";
import romApi, { buildGetRomsQuery, type UpdateRom } from "@/services/api/rom";
import storeUpload from "@/stores/upload";

const { get, post, put } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
}));

vi.mock("@/services/api", () => ({
  default: { post, put, get, delete: vi.fn() },
}));
vi.mock("@/services/socket", () => ({
  default: { emit: vi.fn(), connected: true, connect: vi.fn() },
}));

/** The FormData `updateRom` put on the wire. */
async function sentFields(rom: UpdateRom): Promise<FormData> {
  await romApi.updateRom({ rom });
  return put.mock.calls[0]![1] as FormData;
}

function buildRom(overrides: Partial<UpdateRom> = {}): UpdateRom {
  return { id: 1, name: "Game", ...overrides } as UpdateRom;
}

function startCall(): { body: unknown; headers: Record<string, string> } {
  const start = post.mock.calls.find(([url]) => url === "/roms/upload/start");
  return { body: start?.[1], headers: start?.[2]?.headers ?? {} };
}

describe("updateRom", () => {
  beforeEach(() => {
    put.mockReset();
    put.mockResolvedValue({ data: {} });
  });

  // An id missing from the serializer is silently dropped: the endpoint
  // preserves the stored value for any field the form omits, so the save
  // reports success while the edit never lands.
  it.each([
    "igdb_id",
    "sgdb_id",
    "moby_id",
    "ss_id",
    "launchbox_id",
    "ra_id",
    "flashpoint_id",
    "hasheous_id",
    "tgdb_id",
    "hltb_id",
    "steam_id",
    "libretro_id",
  ])("sends %s", async (field) => {
    const fields = await sentFields(buildRom({ [field]: 1234 }));

    expect(fields.get(field)).toBe("1234");
  });

  it.each([
    "igdb_metadata",
    "moby_metadata",
    "ss_metadata",
    "launchbox_metadata",
    "hasheous_metadata",
    "flashpoint_metadata",
    "hltb_metadata",
    "steam_metadata",
  ])("sends edited raw %s", async (field) => {
    const raw = JSON.stringify({ edited: true });

    const fields = await sentFields(
      buildRom({ raw_metadata: { [field]: raw } }),
    );

    expect(fields.get(`raw_${field}`)).toBe(raw);
  });
});

describe("updateManualMetadata", () => {
  it("sends only manual metadata without file or artwork fields", async () => {
    put.mockReset();
    put.mockResolvedValue({ data: {} });
    await romApi.updateManualMetadata(42, { genres: ["Sports"] });
    expect(put.mock.calls[0]![0]).toBe("/roms/42");
    const fields = put.mock.calls[0]![1] as FormData;
    expect([...fields.keys()]).toEqual(["raw_manual_metadata"]);
    expect(fields.get("raw_manual_metadata")).toBe(
      JSON.stringify({ genres: ["Sports"] }),
    );
  });
});

describe("romApi.uploadRoms", () => {
  beforeEach(() => {
    post.mockReset();
    put.mockReset();
    post.mockResolvedValue({ data: { upload_id: "u-1" } });
    put.mockResolvedValue({ data: { received: 1, total: 1 } });
  });

  it("targets a rom folder through the start payload", async () => {
    const results = await romApi.uploadRoms({
      platformId: 3,
      romId: 42,
      folder: "hack/v2",
      filesToUpload: [new File(["abc"], "fix.ips")],
    });

    expect(results[0]?.status).toBe("fulfilled");
    expect(startCall().headers).toMatchObject({
      "X-Upload-Platform": "3",
      "X-Upload-Filename": "fix.ips",
    });
    expect(startCall().body).toEqual({
      filename: "fix.ips",
      rom_id: 42,
      folder: "hack/v2",
    });
    expect(post).toHaveBeenCalledWith(
      "/roms/upload/u-1/complete",
      null,
      expect.anything(),
    );
  });

  it("names only the file for a platform upload", async () => {
    await romApi.uploadRoms({
      platformId: 3,
      filesToUpload: [new File(["abc"], "game.zip")],
    });

    expect(startCall().body).toEqual({ filename: "game.zip" });
    expect(startCall().headers["X-Upload-Filename"]).toBe("game.zip");
  });

  it("keeps a name outside Latin-1 out of the header", async () => {
    const name = "Relax \uff5c 432Hz.mp3";
    await romApi.uploadRoms({
      platformId: 3,
      romId: 42,
      filesToUpload: [new File(["abc"], name)],
    });

    expect(startCall().body).toEqual({ filename: name, rom_id: 42 });
    expect(startCall().headers["X-Upload-Filename"]).toBe(
      "Relax%20%EF%BD%9C%20432Hz.mp3",
    );
  });

  it("asks the server to replace an existing file only when told to", async () => {
    await romApi.uploadRoms({
      platformId: 3,
      romId: 42,
      folder: "hack",
      overwrite: true,
      filesToUpload: [new File(["abc"], "fix.ips")],
    });

    expect(startCall().body).toEqual({
      filename: "fix.ips",
      rom_id: 42,
      folder: "hack",
      overwrite: true,
    });
  });

  it("treats an empty folder as the rom root", async () => {
    await romApi.uploadRoms({
      platformId: 3,
      romId: 42,
      folder: "",
      filesToUpload: [new File(["abc"], "readme.txt")],
    });

    expect(startCall().body).toEqual({ filename: "readme.txt", rom_id: 42 });
  });

  it("completes an empty file without sending chunks", async () => {
    const results = await romApi.uploadRoms({
      platformId: 3,
      filesToUpload: [new File([], "empty.nsp")],
    });

    expect(results[0]?.status).toBe("fulfilled");
    expect(startCall().headers).toMatchObject({
      "X-Upload-Total-Size": "0",
      "X-Upload-Total-Chunks": "0",
    });
    expect(put).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledWith(
      "/roms/upload/u-1/complete",
      null,
      expect.anything(),
    );
    expect(storeUpload().files[0]?.finished).toBe(true);
  });
});

describe("getRoms sort groups", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ data: {} });
    // Five hours behind UTC, as in New York.
    vi.spyOn(Date.prototype, "getTimezoneOffset").mockReturnValue(300);
  });

  async function sentParams(
    params: Parameters<typeof romApi.getRoms>[0],
  ): Promise<Record<string, unknown>> {
    await romApi.getRoms(params);
    return get.mock.calls[0]![1].params as Record<string, unknown>;
  }

  it("sends the browser's UTC offset with the groups", async () => {
    expect((await sentParams({})).utc_offset).toBe(-300);
  });

  it("leaves the offset out when the groups are off", async () => {
    expect(await sentParams({ withCharIndex: false })).not.toHaveProperty(
      "utc_offset",
    );
  });
});

describe("getRoms game-length range", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ data: {} });
  });

  async function sentParams(
    params: Parameters<typeof romApi.getRoms>[0],
  ): Promise<Record<string, unknown>> {
    await romApi.getRoms(params);
    return get.mock.calls[0]![1].params as Record<string, unknown>;
  }

  it("sends both bounds in seconds", async () => {
    const params = await sentParams({
      hltbMainStoryMin: 18000,
      hltbMainStoryMax: 72000,
    });

    expect(params.hltb_main_story_min).toBe(18000);
    expect(params.hltb_main_story_max).toBe(72000);
  });

  it("omits an unset bound so the range stays open at that end", async () => {
    const params = await sentParams({ hltbMainStoryMax: 36000 });

    expect(params).not.toHaveProperty("hltb_main_story_min");
    expect(params.hltb_main_story_max).toBe(36000);
  });
});

describe("getRoms release year range", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ data: {} });
  });

  it("sends the bounds and omits an unset one", async () => {
    await romApi.getRoms({ releaseYearMin: 1990, releaseYearMax: 1999 });
    await romApi.getRoms({ releaseYearMin: 1990 });

    const [both, open] = get.mock.calls.map((call) => call[1].params);
    expect(both).toMatchObject({
      release_year_min: 1990,
      release_year_max: 1999,
    });
    expect(open).toMatchObject({ release_year_min: 1990 });
    expect(open).not.toHaveProperty("release_year_max");
  });
});

describe("getRoms platform logic", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ data: {} });
  });

  it("sends an exclusion with its platforms", async () => {
    await romApi.getRoms({ platformIds: [2], platformsLogic: "none" });

    expect(get.mock.calls[0]![1].params.platforms_logic).toBe("none");
  });

  it("leaves the logic out without platforms or for an inclusion", async () => {
    await romApi.getRoms({ platformsLogic: "none" });
    await romApi.getRoms({ platformIds: [2], platformsLogic: "any" });

    expect(get.mock.calls[0]![1].params.platforms_logic).toBeUndefined();
    expect(get.mock.calls[1]![1].params.platforms_logic).toBeUndefined();
  });
});

describe("getRoms by id", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ data: {} });
  });

  it("sends the ids in order", async () => {
    await romApi.getRoms({ romIds: [5, 3, 9] });

    expect(get.mock.calls[0]![1].params.rom_ids).toEqual([5, 3, 9]);
  });

  it("leaves rom_ids out of a paged request", async () => {
    await romApi.getRoms({ offset: 72 });

    expect(get.mock.calls[0]![1].params.rom_ids).toBeUndefined();
  });
});

describe("getRoms last played filter", () => {
  it("preserves false for games never played and omits an unset filter", async () => {
    get.mockReset();
    get.mockResolvedValue({ data: {} });

    await romApi.getRoms({ filterLastPlayed: false });
    await romApi.getRoms({ filterLastPlayed: true });
    await romApi.getRoms({});

    expect(get.mock.calls[0]![1].params.last_played).toBe(false);
    expect(get.mock.calls[1]![1].params.last_played).toBe(true);
    expect(get.mock.calls[2]![1].params).not.toHaveProperty("last_played");
  });
});

describe("getRoms rating range", () => {
  it("sends the set bound and omits the other", async () => {
    get.mockReset();
    get.mockResolvedValue({ data: {} });

    await romApi.getRoms({ averageRatingMin: 80 });

    const params = get.mock.calls[0]![1].params;
    expect(params).toMatchObject({
      average_rating_min: 80,
    });
    expect(params).not.toHaveProperty("average_rating_max");
  });
});

describe("getCinemaRoms", () => {
  beforeEach(() => {
    get.mockReset();
  });

  it("asks for the oldest release dates first", async () => {
    get.mockResolvedValue({ data: { items: [{ id: 7 }], total: null } });

    const roms = await romApi.getCinemaRoms("release-old");

    expect(roms).toEqual([{ id: 7 }]);
    expect(get).toHaveBeenCalledWith("/roms", {
      params: expect.objectContaining({
        order_by: "first_release_date",
        order_dir: "asc",
        matched: true,
      }),
    });
  });

  it("only asks for played games when sorting by last played", async () => {
    get.mockResolvedValue({ data: { items: [], total: null } });

    await romApi.getCinemaRoms("played");

    expect(get.mock.calls[0]![1].params).toMatchObject({
      order_by: "last_played",
      last_played: true,
    });
  });

  it("asks for the user's favorites, including unmatched games", async () => {
    const controller = new AbortController();
    get.mockResolvedValue({ data: { items: [{ id: 7 }], total: null } });

    expect(await romApi.getCinemaRoms("favorites", controller.signal)).toEqual([
      { id: 7 },
    ]);
    expect(get).toHaveBeenCalledWith("/roms", {
      params: expect.objectContaining({
        favorite: true,
        matched: undefined,
        order_by: "name",
        order_dir: "asc",
      }),
      signal: controller.signal,
    });
  });

  it("asks for the user's wishlist, including unmatched games", async () => {
    const controller = new AbortController();
    get.mockResolvedValue({ data: { items: [{ id: 8 }], total: null } });

    expect(await romApi.getCinemaRoms("wishlist", controller.signal)).toEqual([
      { id: 8 },
    ]);
    expect(get).toHaveBeenCalledWith("/roms", {
      params: expect.objectContaining({
        statuses: ["wishlist"],
        matched: undefined,
        order_by: "name",
        order_dir: "asc",
      }),
      signal: controller.signal,
    });
  });

  it("only picks games with a verified RetroAchievements set", async () => {
    const controller = new AbortController();
    get
      .mockResolvedValueOnce({ data: { items: [], total: 100 } })
      .mockResolvedValueOnce({
        data: {
          items: [
            {
              id: 1,
              ra_id: 10,
              merged_ra_metadata: {
                hash_match: true,
                achievements: [{ ra_id: 100 }],
              },
            },
            {
              id: 2,
              ra_id: 20,
              merged_ra_metadata: {
                hash_match: false,
                achievements: [{ ra_id: 200 }],
              },
            },
            {
              id: 3,
              ra_id: 30,
              merged_ra_metadata: { hash_match: true, achievements: [] },
            },
            { id: 4, ra_id: null, merged_ra_metadata: null },
          ],
          total: null,
        },
      });

    const roms = await romApi.getCinemaRoms("achievements", controller.signal);

    expect(roms.map((rom) => rom.id)).toEqual([1]);
    expect(get).toHaveBeenCalledTimes(2);
    for (const [, config] of get.mock.calls) {
      expect(config.params).toMatchObject({ has_ra: true, verified: true });
      expect(config.signal).toBe(controller.signal);
    }
  });

  it("tries another filtered page if the first sample has no RA matches", async () => {
    get
      .mockResolvedValueOnce({ data: { items: [], total: 60 } })
      .mockResolvedValueOnce({ data: { items: [], total: null } })
      .mockResolvedValueOnce({
        data: {
          items: [
            {
              id: 5,
              ra_id: 50,
              merged_ra_metadata: {
                hash_match: true,
                achievements: [{ ra_id: 500 }],
              },
            },
          ],
        },
      });

    expect(
      (await romApi.getCinemaRoms("achievements")).map((rom) => rom.id),
    ).toEqual([5]);
    expect(get.mock.calls[2]![1].params).toMatchObject({
      has_ra: true,
      verified: true,
    });
  });

  it("does not fetch an unfiltered page when there are no RA candidates", async () => {
    get.mockResolvedValueOnce({ data: { items: [], total: 0 } });

    expect(await romApi.getCinemaRoms("achievements")).toEqual([]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("passes the same cancellation signal to both random requests", async () => {
    const controller = new AbortController();
    get.mockResolvedValue({ data: { items: [], total: 500 } });

    await romApi.getCinemaRoms("random", controller.signal);

    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[0]![1].signal).toBe(controller.signal);
    expect(get.mock.calls[1]![1].signal).toBe(controller.signal);
  });

  it("does not issue the second random request after cancellation", async () => {
    const controller = new AbortController();
    get.mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve({ data: { items: [], total: 500 } });
    });

    await expect(
      romApi.getCinemaRoms("random", controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("picks a random stretch of the library and shuffles it", async () => {
    get
      .mockResolvedValueOnce({ data: { items: [], total: 500 } })
      .mockResolvedValueOnce({
        data: { items: [{ id: 1 }, { id: 2 }, { id: 3 }], total: null },
      });
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    const roms = await romApi.getCinemaRoms("random");

    expect(get.mock.calls[0]![1].params).toMatchObject({
      limit: 1,
      with_total: true,
    });
    expect(get.mock.calls[1]![1].params).toMatchObject({ offset: 235 });
    expect(roms.map((rom) => rom.id).sort()).toEqual([1, 2, 3]);
    vi.restoreAllMocks();
  });
});

describe("buildGetRomsQuery game modes", () => {
  it("combines game modes and player counts with independent operators", () => {
    expect(
      buildGetRomsQuery({
        selectedGameModes: ["Co-operative", "Split screen"],
        gameModesLogic: "all",
        selectedPlayerCounts: ["2"],
        playerCountsLogic: "any",
      }),
    ).toMatchObject({
      game_modes: ["Co-operative", "Split screen"],
      game_modes_logic: "all",
      player_counts: ["2"],
      player_counts_logic: "any",
    });
  });

  it("defaults to any and omits the operator for an empty filter", () => {
    const selected = buildGetRomsQuery({ selectedGameModes: ["Multiplayer"] });
    expect(selected.game_modes_logic).toBe("any");

    const empty = buildGetRomsQuery({ gameModesLogic: "none" });
    expect(empty.game_modes).toBeUndefined();
    expect(empty.game_modes_logic).toBeUndefined();
  });
});
