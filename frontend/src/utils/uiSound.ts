export const UI_SOUND_THEMES = [
  "off",
  "arcade",
  "console",
  "handheld",
] as const;
export type UiSoundTheme = (typeof UI_SOUND_THEMES)[number];
export type UiSoundAction = "focus" | "activate" | "back";

type Tone = {
  wave: OscillatorType;
  start: number;
  end: number;
  duration: number;
};

const PACKS: Record<
  Exclude<UiSoundTheme, "off">,
  Record<UiSoundAction, Tone>
> = {
  arcade: {
    focus: { wave: "square", start: 440, end: 350, duration: 0.035 },
    activate: { wave: "square", start: 560, end: 810, duration: 0.075 },
    back: { wave: "square", start: 440, end: 220, duration: 0.09 },
  },
  console: {
    focus: { wave: "triangle", start: 360, end: 310, duration: 0.04 },
    activate: { wave: "triangle", start: 480, end: 720, duration: 0.095 },
    back: { wave: "triangle", start: 380, end: 160, duration: 0.115 },
  },
  handheld: {
    focus: { wave: "sine", start: 780, end: 560, duration: 0.04 },
    activate: { wave: "sine", start: 870, end: 1250, duration: 0.068 },
    back: { wave: "sine", start: 650, end: 300, duration: 0.08 },
  },
};

export function resolveUiSoundTheme(value: string): UiSoundTheme {
  return UI_SOUND_THEMES.find((theme) => theme === value) ?? "off";
}

export function uiSoundTone(theme: string, action: UiSoundAction): Tone | null {
  const resolved = resolveUiSoundTheme(theme);
  return resolved === "off" ? null : PACKS[resolved][action];
}

export function uiSoundGain(volume: string): number {
  const n = Number(volume);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n / 100)) * 0.15 : 0;
}

export function createUiSoundPlayer() {
  let context: AudioContext | null = null;
  let current: OscillatorNode | null = null;
  let generation = 0;
  let lastPlayed = -Infinity;

  function stop() {
    generation++;
    if (current) {
      try {
        current.stop();
      } catch {
        // The oscillator may have ended already.
      }
      current = null;
    }
  }

  async function play(
    theme: string,
    action: UiSoundAction,
    volume: string,
    allowed: () => boolean,
  ): Promise<void> {
    const tone = uiSoundTone(theme, action);
    const level = uiSoundGain(volume);
    if (!tone || !level || !allowed() || typeof AudioContext === "undefined")
      return;
    const now = performance.now();
    if (now - lastPlayed < 55) return;
    lastPlayed = now;
    stop();
    const token = generation;
    try {
      context ??= new AudioContext();
      if (context.state === "suspended") await context.resume();
      if (generation !== token || !allowed() || context.state !== "running")
        return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const at = context.currentTime;
      oscillator.type = tone.wave;
      oscillator.frequency.setValueAtTime(tone.start, at);
      oscillator.frequency.exponentialRampToValueAtTime(
        tone.end,
        at + tone.duration,
      );
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(level, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + tone.duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      current = oscillator;
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
        if (current === oscillator) current = null;
      };
      oscillator.start(at);
      oscillator.stop(at + tone.duration);
    } catch {
      // Autoplay restrictions or missing audio devices must not break the UI.
    }
  }

  function dispose() {
    stop();
    if (context) void context.close().catch(() => undefined);
    context = null;
    lastPlayed = -Infinity;
  }

  return { play, stop, dispose };
}
