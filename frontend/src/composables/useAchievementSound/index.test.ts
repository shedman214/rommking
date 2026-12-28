import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUISettings } from "@/composables/useUISettings";
import storeAuth from "@/stores/auth";
import { userFixture } from "@/utils/user.fixtures";
import {
  builtinSoundUrl,
  forgetCustomSound,
  pickSound,
  useAchievementSound,
} from "./index";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/services/api", () => ({ default: { get } }));

const played: FakeAudio[] = [];
class FakeAudio {
  volume = 1;
  duration = 1.2;
  readyState = 1;
  play = vi.fn(() => Promise.resolve());
  src: string;
  constructor(src: string) {
    this.src = src;
    played.push(this);
  }
}

beforeEach(() => {
  played.length = 0;
  get.mockReset();
  forgetCustomSound();
  vi.stubGlobal("Audio", FakeAudio);
  storeAuth().user = userFixture({ id: 3 });
  const s = useUISettings();
  s.achievementSound.value = "retro";
  s.achievementSoundRandom.value = false;
  s.achievementSoundVolume.value = "70";
  s.achievementSoundCustom.value = false;
});

describe("pickSound", () => {
  it("is off when the player turned it off", () => {
    expect(pickSound("off", false, true)).toBeNull();
    expect(pickSound("off", true, true)).toBeNull();
  });

  it("plays the chosen sound, Retro for anything unknown", () => {
    expect(pickSound("crystal", false, false)).toBe("crystal");
    expect(pickSound("nope", false, false)).toBe("retro");
  });

  it("falls back to Retro when the own sound is gone", () => {
    expect(pickSound("custom", false, false)).toBe("retro");
    expect(pickSound("custom", false, true)).toBe("custom");
  });

  it("random picks from the four, plus the own sound when there is one", () => {
    expect(pickSound("retro", true, false, () => 0)).toBe("crystal");
    expect(pickSound("retro", true, false, () => 0.99)).toBe("pop");
    expect(pickSound("retro", true, true, () => 0.99)).toBe("custom");
  });
});

describe("useAchievementSound", () => {
  it("plays Retro by default at the chosen volume and reports its length", async () => {
    const ms = await useAchievementSound().playUnlock();

    expect(played).toHaveLength(1);
    expect(played[0]!.src).toBe(builtinSoundUrl("retro"));
    expect(played[0]!.volume).toBeCloseTo(0.7);
    expect(ms).toBe(1200);
  });

  it("plays nothing when the sound is off", async () => {
    useUISettings().achievementSound.value = "off";

    expect(await useAchievementSound().playUnlock()).toBeNull();
    expect(played).toHaveLength(0);
  });

  it("fetches the player's own sound once", async () => {
    const s = useUISettings();
    s.achievementSound.value = "custom";
    s.achievementSoundCustom.value = true;
    get.mockResolvedValue({ data: new Blob(["x"], { type: "audio/mpeg" }) });
    const createObjectURL = vi.fn(() => "blob:own");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });

    await useAchievementSound().playUnlock();
    await useAchievementSound().playUnlock();

    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/users/3/achievement-sound", {
      responseType: "blob",
    });
    expect(played.map((a) => a.src)).toEqual(["blob:own", "blob:own"]);
  });

  it("uses Retro when the own sound can't be fetched", async () => {
    const s = useUISettings();
    s.achievementSound.value = "custom";
    s.achievementSoundCustom.value = true;
    get.mockRejectedValue(new Error("404"));

    await useAchievementSound().playUnlock();

    expect(played[0]!.src).toBe(builtinSoundUrl("retro"));
  });

  it("reports nothing when the browser blocks playback", async () => {
    class Blocked extends FakeAudio {
      override play = vi.fn(() => Promise.reject(new Error("NotAllowed")));
    }
    vi.stubGlobal("Audio", Blocked);

    expect(await useAchievementSound().playUnlock()).toBeNull();
  });
});
