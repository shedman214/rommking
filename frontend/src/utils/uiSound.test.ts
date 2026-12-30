import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createUiSoundPlayer,
  resolveUiSoundTheme,
  UI_SOUND_THEMES,
  uiSoundGain,
  uiSoundTone,
} from "./uiSound";

afterEach(() => vi.unstubAllGlobals());

describe("UI sound effects", () => {
  it("defaults to silence and rejects unknown preferences", () => {
    expect(resolveUiSoundTheme("unknown")).toBe("off");
    expect(uiSoundTone("off", "activate")).toBeNull();
    expect(uiSoundGain("bad")).toBe(0);
    expect(uiSoundGain("-10")).toBe(0);
    expect(uiSoundGain("200")).toBe(0.15);
  });

  it("ships distinct short sound effects for each pack", () => {
    const themes = UI_SOUND_THEMES.filter((theme) => theme !== "off");
    for (const theme of themes) {
      for (const action of ["focus", "activate", "back"] as const) {
        expect(uiSoundTone(theme, action)?.duration).toBeLessThan(0.15);
      }
    }
    expect(
      new Set(themes.map((theme) => uiSoundTone(theme, "activate")?.wave)).size,
    ).toBe(3);
  });

  it("never opens an audio context when silent or gameplay owns input", async () => {
    const Audio = vi.fn();
    vi.stubGlobal("AudioContext", Audio);
    const player = createUiSoundPlayer();
    await player.play("off", "activate", "100", () => true);
    await player.play("arcade", "activate", "0", () => true);
    await player.play("arcade", "activate", "100", () => false);
    expect(Audio).not.toHaveBeenCalled();
    player.dispose();
  });

  it("does not play a delayed sound after the app enters a game", async () => {
    let resume!: () => void;
    const resumed = new Promise<void>((resolve) => (resume = resolve));
    const createOscillator = vi.fn();
    const close = vi.fn().mockResolvedValue(undefined);
    const context = {
      state: "suspended",
      resume: () => resumed,
      createOscillator,
      close,
    };
    vi.stubGlobal(
      "AudioContext",
      class {
        constructor() {
          return context;
        }
      },
    );
    const player = createUiSoundPlayer();
    let allowed = true;
    const pending = player.play("arcade", "focus", "25", () => allowed);
    allowed = false;
    context.state = "running";
    player.stop();
    resume();
    await pending;
    expect(createOscillator).not.toHaveBeenCalled();
    player.dispose();
    expect(close).toHaveBeenCalled();
  });
});
