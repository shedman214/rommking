import { beforeEach, describe, expect, it, vi } from "vitest";
import { noteStreamStart, takeRecap } from "./index";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/services/api", () => ({ default: { get } }));

const live = (ids: number[]) => ({
  data: { available: true, earned: ids.map((ra_id) => ({ ra_id })) },
});
const ACH = [
  { ra_id: 1, title: "First" },
  { ra_id: 2, title: "Second" },
];
const noWait = () => Promise.resolve();

describe("useAchievementRecap", () => {
  beforeEach(() => {
    sessionStorage.clear();
    get.mockReset();
  });

  it("names what was unlocked since the stream started, once", async () => {
    get.mockResolvedValueOnce(live([1]));
    await noteStreamStart(5);
    get.mockResolvedValueOnce(live([1, 2]));

    expect(await takeRecap(5, ACH, noWait)).toEqual([
      { ra_id: 2, title: "Second" },
    ]);
    expect(await takeRecap(5, ACH, noWait)).toBeNull();
    expect(get).toHaveBeenCalledWith("/roms/5/achievements/live");
  });

  it("looks a second time while RetroAchievements catches up", async () => {
    get.mockResolvedValueOnce(live([]));
    await noteStreamStart(5);
    get.mockResolvedValueOnce(live([])).mockResolvedValueOnce(live([1]));
    const wait = vi.fn(noWait);

    expect(await takeRecap(5, ACH, wait)).toEqual([
      { ra_id: 1, title: "First" },
    ]);
    expect(wait).toHaveBeenCalledOnce();
  });

  it("says nothing without a stream, or when nothing new came", async () => {
    expect(await takeRecap(5, ACH, noWait)).toBeNull();
    expect(get).not.toHaveBeenCalled();

    get.mockResolvedValue(live([1]));
    await noteStreamStart(5);
    expect(await takeRecap(5, ACH, noWait)).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it("keeps nothing when live progress is unavailable", async () => {
    get.mockResolvedValueOnce({ data: { available: false, earned: [] } });
    await noteStreamStart(5);
    expect(sessionStorage.length).toBe(0);
  });
});
