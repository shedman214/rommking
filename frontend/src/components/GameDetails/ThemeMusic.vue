<script setup lang="ts">
// ThemeMusic: Plex/Jellyfin-style theme music on a game's page. Plays the
// game's title theme from its soundtrack, fades in at a low volume, plays once
// (like Plex — it does not repeat),
// and fades out when the page is left (or Play / the Jukebox starts).
// Settings › Interface turns it on/off and sets the volume; the small button
// here mutes it for now, and its menu picks another track as the game's theme
// (remembered per game on this device). Phones only allow sound after a tap,
// so there it starts on the first tap. Silent for games without a soundtrack.
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { useUISettings } from "@/composables/useUISettings";
import useSoundtrackPlayer from "@/islands/music/store";
import romApi from "@/services/api/rom";
import storeRoms from "@/stores/roms";
import { panelTracksFromRom } from "@/islands/music/utils/soundtrackTracks";
import { RIcon } from "@/lib";
import type { DetailedRom } from "@/stores/roms";

const props = defineProps<{ rom: DetailedRom }>();

const { t } = useI18n();
const { themeMusic, themeMusicVolume } = useUISettings();
const jukebox = useSoundtrackPlayer();

// rommking: an uploaded theme (or theme.mp3 in the game's folder) comes first,
// like Plex/Jellyfin; then the soundtrack's tracks.
const THEME_TRACK_ID = -1;
const customTheme = computed(
  () => props.rom.resolved_artwork?.find((a) => a.slot === "theme") ?? null,
);
const tracks = computed(() => {
  const list = panelTracksFromRom(props.rom, new Map()).map((x) => ({
    id: x.id,
    title: x.title,
    fileName: x.fileName,
    url: x.url,
  }));
  if (customTheme.value) {
    list.unshift({
      id: THEME_TRACK_ID,
      title:
        customTheme.value.file_name === "preludarr"
          ? t("rom.theme-preludarr")
          : t("rom.theme-custom"),
      fileName: "theme",
      url: customTheme.value.url,
    });
  }
  return list;
});
const THEME_HINT = /\b(title|theme|opening|main|intro|overture|prologue)\b/i;
const storeKey = computed(() => `rommking_theme_track_${props.rom.id}`);

function savedTrackId(): number | null {
  try {
    const v = Number(localStorage.getItem(storeKey.value));
    return Number.isFinite(v) && v !== 0 ? v : null;
  } catch {
    return null;
  }
}
const chosenId = ref<number | null>(savedTrackId());
watch(storeKey, () => (chosenId.value = savedTrackId()));

const track = computed(() => {
  const list = tracks.value;
  if (!list.length) return null;
  return (
    list.find((x) => x.id === chosenId.value) ??
    list.find((x) => x.id === THEME_TRACK_ID) ??
    list.find((x) => THEME_HINT.test(x.title) || THEME_HINT.test(x.fileName)) ??
    list[0]!
  );
});

const target = computed(() => Math.min(1, Math.max(0, Number(themeMusicVolume.value) / 100 || 0.3)));
const muted = ref(false);
const menuOpen = ref(false);
let audio: HTMLAudioElement | null = null;
let waitingForTap = false;
let unmounted = false;
// Every element this page started, each with its own fade timer, so a new
// fade can never cancel an old track's fade-out (that left a track looping
// in the background after leaving the game page).
const fades = new Map<HTMLAudioElement, ReturnType<typeof setInterval>>();
const started = new Set<HTMLAudioElement>();

function fadeTo(
  volume: number,
  ms: number,
  done?: () => void,
  el: HTMLAudioElement | null = audio,
) {
  if (!el) return;
  const prev = fades.get(el);
  if (prev) clearInterval(prev);
  const start = el.volume;
  const steps = Math.max(1, Math.round(ms / 50));
  let i = 0;
  const timer = setInterval(() => {
    i += 1;
    el.volume = Math.min(1, Math.max(0, start + ((volume - start) * i) / steps));
    if (i >= steps) {
      clearInterval(timer);
      fades.delete(el);
      done?.();
    }
  }, 50);
  fades.set(el, timer);
}

function kill(el: HTMLAudioElement) {
  const timer = fades.get(el);
  if (timer) clearInterval(timer);
  fades.delete(el);
  started.delete(el);
  el.pause();
  el.removeAttribute("src");
  el.load();
}

function stop(ms = 800) {
  const el = audio;
  if (!el) return;
  audio = null;
  fadeTo(0, ms, () => kill(el), el);
}

/** Leaving the page: silence everything this page ever started, now. */
function stopAll() {
  audio = null;
  for (const el of [...started]) kill(el);
}

function onFirstTap() {
  waitingForTap = false;
  window.removeEventListener("pointerdown", onFirstTap, true);
  window.removeEventListener("keydown", onFirstTap, true);
  void start();
}

async function start() {
  if (unmounted) return;
  const fading = audio;
  stop(300);
  // Anything else this page started (e.g. the previous game's theme) goes now.
  for (const el of [...started]) if (el !== fading) kill(el);
  const tr = track.value;
  if (!themeMusic.value || muted.value || !tr || jukebox.isPlaying) return;
  const el = new Audio(tr.url);
  // Plays once, like Plex: when it ends, it stays quiet until the page is
  // opened again (or it is unmuted / another track is picked).
  el.loop = false;
  el.addEventListener("ended", () => {
    if (audio === el) audio = null;
    kill(el);
  });
  el.volume = 0;
  audio = el;
  started.add(el);
  try {
    await el.play();
    if (audio === el && !unmounted) fadeTo(target.value, 1500);
    else kill(el); // muted or left while play() was starting
  } catch {
    // Autoplay blocked (phones): start on the first tap anywhere.
    if (audio === el) audio = null;
    kill(el);
    if (unmounted) return;
    if (!waitingForTap) {
      waitingForTap = true;
      window.addEventListener("pointerdown", onFirstTap, { capture: true, once: true });
      window.addEventListener("keydown", onFirstTap, { capture: true, once: true });
    }
  }
}

watch(() => [props.rom.id, track.value?.id, themeMusic.value], () => void start(), { immediate: true });
watch(target, (v) => audio && fadeTo(v, 300));
// The Jukebox wins: fade the theme out when it starts playing.
watch(() => jukebox.isPlaying, (playing) => playing && stop());

function toggleMute() {
  muted.value = !muted.value;
  if (muted.value) stop(400);
  else void start();
}

function pick(id: number) {
  chosenId.value = id;
  try {
    localStorage.setItem(storeKey.value, String(id));
  } catch {
    // Remembering is best-effort.
  }
  menuOpen.value = false;
}

// rommking: pick up a theme Preludarr (or an upload) added while this page is
// open — on demand from the menu, and automatically when the tab/app comes
// back into view (at most every 30 s). The player restarts on its own when
// the theme track changes.
const checking = ref(false);
const checkNote = ref("");
let lastCheck = Date.now();
async function checkForTheme(manual = false) {
  if (checking.value) return;
  checking.value = true;
  lastCheck = Date.now();
  const before = customTheme.value?.url ?? null;
  try {
    const { data } = await romApi.getRom({ romId: props.rom.id });
    const roms = storeRoms();
    if (roms.currentRom?.id === data.id) {
      roms.setCurrentRom({ ...roms.currentRom, resolved_artwork: data.resolved_artwork });
    }
    const after = (data.resolved_artwork ?? []).find((a) => a.slot === "theme")?.url ?? null;
    if (manual) {
      checkNote.value = after && after !== before ? t("rom.theme-found") : t("rom.theme-up-to-date");
      setTimeout(() => (checkNote.value = ""), 3000);
    }
  } catch {
    if (manual) checkNote.value = t("rom.theme-check-failed");
  } finally {
    checking.value = false;
  }
}
function onVisible() {
  if (document.visibilityState === "visible" && Date.now() - lastCheck > 30_000) void checkForTheme();
}
document.addEventListener("visibilitychange", onVisible);
window.addEventListener("focus", onVisible);

function leave() {
  unmounted = true;
  waitingForTap = false;
  window.removeEventListener("pointerdown", onFirstTap, true);
  window.removeEventListener("keydown", onFirstTap, true);
  stopAll();
}
onBeforeUnmount(() => {
  document.removeEventListener("visibilitychange", onVisible);
  window.removeEventListener("focus", onVisible);
  leave();
});
// Leaving the game page entirely (even if the component lingers for a
// transition) stops everything. Moving to ANOTHER game reuses this component:
// the rom-id watcher above stops the old theme and starts the new one, so that
// must not mark the player as left (it used to, and the next game stayed silent).
const route = useRoute();
const romRoute = route.name;
watch(
  () => route.name,
  (name) => {
    if (name !== romRoute) leave();
  },
);
</script>

<template>
  <div v-if="themeMusic && tracks.length" class="r-theme">
    <button
      type="button"
      class="r-theme__btn"
      :aria-label="muted ? t('rom.theme-unmute') : t('rom.theme-mute')"
      :title="muted ? t('rom.theme-unmute') : t('rom.theme-mute')"
      @click="toggleMute"
    >
      <RIcon :icon="muted ? 'mdi-music-off' : 'mdi-music'" size="18" />
    </button>
    <button
      v-if="tracks.length >= 1"
      type="button"
      class="r-theme__btn"
      :aria-label="t('rom.theme-pick')"
      :title="t('rom.theme-pick')"
      :aria-expanded="menuOpen"
      @click="menuOpen = !menuOpen"
    >
      <RIcon icon="mdi-playlist-music" size="18" />
    </button>
    <ul v-if="menuOpen" class="r-theme__menu" role="listbox">
      <li
        v-for="tr in tracks"
        :key="tr.id"
        role="option"
        :aria-selected="tr.id === track?.id"
        :class="{ 'r-theme__item--on': tr.id === track?.id }"
        @click="pick(tr.id)"
      >
        <RIcon v-if="tr.id === track?.id" icon="mdi-check" size="14" />
        <span>{{ tr.title }}</span>
      </li>
      <li class="r-theme__check" role="option" aria-selected="false" @click.stop="checkForTheme(true)">
        <RIcon :icon="checking ? 'mdi-loading' : 'mdi-refresh'" size="14" :class="{ 'r-theme__spin': checking }" />
        <span>{{ checkNote || t("rom.theme-check") }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.r-theme {
  position: absolute;
  top: 12px;
  right: 16px;
  z-index: 30;
  display: flex;
  gap: 6px;
}
.r-theme__btn {
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  border: 1px solid rgb(255 255 255 / 0.25);
  background: rgb(0 0 0 / 0.45);
  color: #fff;
  cursor: pointer;
  backdrop-filter: blur(4px);
}
.r-theme__btn:hover {
  background: rgb(0 0 0 / 0.65);
}
.r-theme__menu {
  z-index: 20;
  border: 1px solid rgb(255 255 255 / 0.14);
  backdrop-filter: blur(14px);
  position: absolute;
  top: 46px;
  right: 0;
  width: min(320px, calc(100vw - 32px));
  max-height: 50vh;
  overflow-y: auto;
  margin: 0;
  padding: 6px;
  list-style: none;
  border-radius: 10px;
  background: rgb(18 16 28 / 0.94);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.45);
}
.r-theme__menu li {
  color: #fff;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
}
.r-theme__menu li:hover {
  background: var(--r-color-surface, rgb(255 255 255 / 0.06));
}
.r-theme__check {
  border-top: 1px solid rgb(255 255 255 / 0.12);
  margin-top: 4px;
  opacity: 0.9;
}
.r-theme__spin {
  animation: r-theme-spin 0.8s linear infinite;
}
@keyframes r-theme-spin {
  to {
    transform: rotate(360deg);
  }
}
.r-theme__item--on {
  font-weight: 600;
}
</style>
