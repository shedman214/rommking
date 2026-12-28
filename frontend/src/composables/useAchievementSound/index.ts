// rommking: the sound played when the player unlocks an achievement while
// streaming. Four built-in sounds ship with RomKing ("retro" is the default),
// players can upload one of their own, pick a random one each time, or turn
// the sound off. `play` returns how long the sound lasts, so the stream can
// turn the game down for exactly that long.
import { useUISettings } from "@/composables/useUISettings";
import api from "@/services/api";
import storeAuth from "@/stores/auth";

export const BUILTIN_SOUNDS = ["crystal", "retro", "trophy", "pop"] as const;
export type BuiltinSound = (typeof BUILTIN_SOUNDS)[number];
export type SoundChoice = BuiltinSound | "custom" | "off";

export const DEFAULT_SOUND: BuiltinSound = "retro";
// How long to assume a sound lasts when the browser cannot tell.
export const FALLBACK_MS = 2500;

export function builtinSoundUrl(id: BuiltinSound): string {
  return `/sounds/achievements/${id}.mp3`;
}

function isBuiltin(value: string): value is BuiltinSound {
  return (BUILTIN_SOUNDS as readonly string[]).includes(value);
}

/** The sound to play for one unlock, or null when the sound is off. */
export function pickSound(
  choice: string,
  random: boolean,
  hasCustom: boolean,
  rand: () => number = Math.random,
): BuiltinSound | "custom" | null {
  if (choice === "off") return null;
  if (random) {
    const pool: (BuiltinSound | "custom")[] = [...BUILTIN_SOUNDS];
    if (hasCustom) pool.push("custom");
    return pool[Math.floor(rand() * pool.length)] ?? DEFAULT_SOUND;
  }
  if (choice === "custom") return hasCustom ? "custom" : DEFAULT_SOUND;
  return isBuiltin(choice) ? choice : DEFAULT_SOUND;
}

// The player's own sound, fetched once per page (it needs the API's auth).
let custom: { userId: number; url: string } | null = null;

export function forgetCustomSound(): void {
  if (custom) URL.revokeObjectURL(custom.url);
  custom = null;
}

async function customSoundUrl(userId: number): Promise<string | null> {
  if (custom?.userId === userId) return custom.url;
  try {
    const { data } = await api.get<Blob>(`/users/${userId}/achievement-sound`, {
      responseType: "blob",
    });
    forgetCustomSound();
    custom = { userId, url: URL.createObjectURL(data) };
    return custom.url;
  } catch {
    return null;
  }
}

function durationOf(audio: HTMLAudioElement): Promise<number> {
  return new Promise((resolve) => {
    const done = () =>
      resolve(
        Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.round(audio.duration * 1000)
          : FALLBACK_MS,
      );
    if (audio.readyState >= 1) return done();
    audio.addEventListener("loadedmetadata", done, { once: true });
    window.setTimeout(done, 1500);
  });
}

export function useAchievementSound() {
  const auth = storeAuth();
  const {
    achievementSound,
    achievementSoundRandom,
    achievementSoundVolume,
    achievementSoundDuck,
    achievementSoundCustom,
  } = useUISettings();

  async function urlFor(sound: BuiltinSound | "custom"): Promise<string> {
    if (sound !== "custom") return builtinSoundUrl(sound);
    const userId = auth.user?.id;
    const url = userId ? await customSoundUrl(userId) : null;
    return url ?? builtinSoundUrl(DEFAULT_SOUND);
  }

  /** Play one sound (a preview, or an unlock). Resolves to its length in ms, or null if it did not play. */
  async function playSound(
    sound: BuiltinSound | "custom",
  ): Promise<number | null> {
    const audio = new Audio(await urlFor(sound));
    const volume = Number(achievementSoundVolume.value);
    audio.volume = Number.isFinite(volume)
      ? Math.min(1, Math.max(0, volume / 100))
      : 0.7;
    try {
      await audio.play();
    } catch {
      return null; // autoplay blocked or the file is unreadable
    }
    return durationOf(audio);
  }

  /** Play the player's unlock sound, following their settings. */
  async function playUnlock(): Promise<number | null> {
    const sound = pickSound(
      achievementSound.value,
      achievementSoundRandom.value,
      achievementSoundCustom.value,
    );
    return sound ? playSound(sound) : null;
  }

  return {
    achievementSound,
    achievementSoundRandom,
    achievementSoundVolume,
    achievementSoundDuck,
    achievementSoundCustom,
    playSound,
    playUnlock,
  };
}
