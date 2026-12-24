<script setup lang="ts">
// HowToPlay (rommking): a short "how to play" card on the game page: the
// basics every game shares, a note for platforms that play differently
// (mouse-driven ScummVM games, touch screens, arcade coins), and two guides
// shown only where they apply: playing together (2+ players) and changing
// discs (multi-disc games).
import { computed, ref, watch } from "vue";
import { RIcon } from "@/lib";
import api from "@/services/api";

const props = defineProps<{
  platformSlug: string | null | undefined;
  /** The game's player count from its metadata, e.g. "1-4" or "2". */
  playerCount?: string | null | undefined;
  /** The entry's file name, e.g. "Final Fantasy IX (USA) (Disc 2).chd". */
  fsName?: string | null | undefined;
  /** The names of the entry's files. */
  fileNames?: readonly string[] | undefined;
  /** The game's name, for the Pokémon Stadium Transfer Pak note. */
  gameName?: string | null | undefined;
  /** The game's id, to link the games it pairs with. */
  romId?: number | null | undefined;
}>();

const PLATFORM_NOTES: Record<string, string[]> = {
  scummvm: [
    "Point-and-click: use the mouse (or tap on a phone) to move and act.",
    "Save from the game's own menu. Some ScummVM games can't use RomKing's save slots; their in-game saves are kept when you exit.",
  ],
  arcade: ["Press Select to insert a coin, then Start."],
  neogeomvs: ["Press Select to insert a coin, then Start."],
  nds: ["The bottom screen is a touch screen: click or tap it."],
  "nintendo-dsi": ["The bottom screen is a touch screen: click or tap it."],
  "3ds": ["The bottom screen is a touch screen: click or tap it."],
  dc: ["Analog stick and triggers work best with a controller."],
  n64: ["Analog stick works best with a controller."],
  wii: ["The pointer follows your mouse or right stick."],
};

const notes = computed(() => PLATFORM_NOTES[props.platformSlug ?? ""] ?? []);

// Highest number in the player count ("1-4" -> 4, "2" -> 2).
const maxPlayers = computed(() => {
  const counts = (props.playerCount ?? "").match(/\d+/g)?.map(Number) ?? [];
  return counts.length ? Math.max(...counts) : 1;
});

// rommking: Pokémon Stadium's Transfer Pak, noted on both sides.
const name = computed(() => (props.gameName ?? "").toLowerCase());
const isPokemon = computed(() => /pok[eé]mon/.test(name.value));
const stadium = computed<1 | 2 | null>(() => {
  if (props.platformSlug !== "n64" || !/pok[eé]mon stadium/.test(name.value)) {
    return null;
  }
  return /stadium\s*2/.test(name.value) ? 2 : 1;
});
const cartridge = computed<"gen1" | "gen2" | null>(() => {
  if (!isPokemon.value || !["gb", "gbc"].includes(props.platformSlug ?? "")) {
    return null;
  }
  if (/\b(red|blue|yellow)\b/.test(name.value)) return "gen1";
  if (/\b(gold|silver|crystal)\b/.test(name.value)) return "gen2";
  return null;
});

// The games on the other side of the Transfer Pak, as links into the library.
interface PakLink {
  rom_id: number;
  name: string;
}
const pakLinks = ref<PakLink[]>([]);
watch(
  () => [props.romId, stadium.value, cartridge.value] as const,
  async ([id, s, c]) => {
    pakLinks.value = [];
    if (!id || (!s && !c)) return;
    try {
      const { data } = await api.get<PakLink[]>(
        `/rommking/roms/${id}/transferpak/links`,
      );
      if (props.romId === id) pakLinks.value = data;
    } catch {
      pakLinks.value = [];
    }
  },
  { immediate: true },
);

const DISC_FILE = /\.(cue|chd|iso|bin|gdi|cdi|ccd|img|pbp|cso|rvz|gcm)$/i;
const DISC_TAG = /\b(disc|disk|cd)\s*\d/i;
// One entry holding a playlist of several discs: Swap disc works mid-game.
const hasPlaylist = computed(() =>
  (props.fileNames ?? []).some((f) => f.toLowerCase().endsWith(".m3u")),
);
const multiDisc = computed(
  () =>
    DISC_TAG.test(props.fsName ?? "") ||
    hasPlaylist.value ||
    (props.fileNames ?? []).filter((f) => DISC_FILE.test(f) && DISC_TAG.test(f))
      .length > 1,
);
</script>

<template>
  <section class="r-howto" aria-labelledby="r-howto-title">
    <h3 id="r-howto-title" class="r-howto__title">
      <RIcon icon="mdi-gamepad-variant-outline" size="18" />
      How to play
    </h3>
    <ul class="r-howto__list">
      <li>
        <strong>Controller:</strong> plug in or pair any gamepad and press a
        button once so the browser sees it.
      </li>
      <li>
        <strong>Phone or tablet:</strong> an on-screen controller appears
        automatically.
      </li>
      <li>
        <strong>Streaming:</strong> press Esc twice (or hold Select + Start on a
        pad) for the exit menu. Save to a slot from the stream bar; your
        progress comes back when you press Play again.
      </li>
      <li v-for="(note, i) in notes" :key="i" class="r-howto__note">
        {{ note }}
      </li>
    </ul>

    <div v-if="maxPlayers >= 2" class="r-howto__guide" data-guide="multiplayer">
      <h4 class="r-howto__subtitle">
        <RIcon icon="mdi-account-multiple-outline" size="16" />
        Playing together ({{
          maxPlayers === 2 ? "2 players" : `up to ${maxPlayers} players`
        }})
      </h4>
      <ol class="r-howto__list">
        <li>
          <strong>On one screen:</strong> connect one controller per player to
          the computer or TV showing the game. Each controller becomes the next
          player (P1, P2…), just like a real console.
        </li>
        <li>
          <strong>Each on their own device:</strong> before you start the
          stream, turn on <strong>Multiplayer mode</strong> in stream setup.
          Family or friends open this game in RomKing and press
          <strong>Join</strong>. Each gets their own player slot, with a
          controller or the on-screen buttons on a phone.
        </li>
        <li>
          <strong>Phones and tablets:</strong> the on-screen buttons on one
          device are for one player only. So each player joins from their own
          phone or tablet (Multiplayer mode, then Join), or you pair Bluetooth
          controllers to one tablet, one per player, and play on that screen.
        </li>
        <li>
          Choose the 2-player (or more) mode in the game's own menu. The host
          saves and exits for everyone.
        </li>
      </ol>
    </div>

    <div v-if="multiDisc" class="r-howto__guide" data-guide="discs">
      <h4 class="r-howto__subtitle">
        <RIcon icon="mdi-disc" size="16" />
        Changing discs
      </h4>
      <ol v-if="hasPlaylist" class="r-howto__list">
        <li>
          When the game asks for the next disc, press
          <strong>Swap disc</strong> on the stream bar and pick it. The game
          carries on from where you are.
        </li>
        <li>
          Your in-game saves are on your own memory card, which every disc of
          this game shares.
        </li>
      </ol>
      <ol v-else class="r-howto__list">
        <li>
          When the game asks for the next disc, save at a save point (the game's
          own save, not a save slot).
        </li>
        <li>
          Exit the stream and start the next disc's entry of this game (for
          example "Disc 2").
        </li>
        <li>
          On the title screen choose <strong>Continue</strong> or
          <strong>Load</strong> and pick that save. In-game saves are on your
          own memory card, which every disc shares, so nothing is lost.
        </li>
        <li>
          Save slots and the autosave belong to one disc only, so always use the
          game's own save to change discs.
        </li>
      </ol>
    </div>

    <div
      v-if="stadium || cartridge"
      class="r-howto__guide"
      data-guide="transferpak"
    >
      <h4 class="r-howto__subtitle">
        <RIcon icon="mdi-swap-horizontal" size="16" />
        Works with
        {{
          stadium
            ? "your Game Boy Pokémon games"
            : cartridge === "gen1"
              ? "Pokémon Stadium & Stadium 2"
              : "Pokémon Stadium 2"
        }}
        (Transfer Pak)
      </h4>
      <ol v-if="stadium" class="r-howto__list">
        <li>
          Play Pokémon
          {{
            stadium === 2
              ? "Red, Blue, Yellow, Gold, Silver or Crystal"
              : "Red, Blue or Yellow"
          }}
          in RomKing so you have a save.
        </li>
        <li>
          In stream setup, pick that save under
          <strong>Transfer Pak</strong>, then start the stream.
        </li>
        <li>
          Your own Pokémon are now in Stadium, just like plugging the cartridge
          in back in the day.
        </li>
      </ol>
      <p v-else class="r-howto__note r-howto__plain">
        Your Pokémon from this game can battle in
        {{
          cartridge === "gen1"
            ? "Pokémon Stadium and Stadium 2"
            : "Pokémon Stadium 2"
        }}
        on the Nintendo 64: open Stadium, and in stream setup pick this game's
        save under <strong>Transfer Pak</strong>.
      </p>
      <div v-if="pakLinks.length" class="r-howto__links">
        <span class="r-howto__links-label">
          {{ stadium ? "Your Game Boy games:" : "Open:" }}
        </span>
        <router-link
          v-for="g in pakLinks"
          :key="g.rom_id"
          :to="`/rom/${g.rom_id}`"
          class="r-howto__chip"
        >
          {{ g.name }}
        </router-link>
      </div>
    </div>

    <router-link to="/guide" class="r-howto__more">
      📖 Open the full RomKing guide
    </router-link>
  </section>
</template>

<style scoped>
.r-howto {
  margin-top: 16px;
  padding: 14px 16px;
  border: 1px solid var(--r-color-border);
  border-radius: 12px;
  background: var(--r-color-surface);
}
.r-howto__title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  font-size: 15px;
}
.r-howto__list {
  margin: 0;
  padding-left: 18px;
  color: var(--r-color-fg-secondary);
  font-size: 13px;
  line-height: 1.5;
}
.r-howto__note {
  color: var(--r-color-fg);
}
.r-howto__guide {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--r-color-border);
}
.r-howto__guide ol.r-howto__list {
  padding-left: 22px;
  list-style: decimal;
}
.r-howto__guide ol.r-howto__list li + li {
  margin-top: 4px;
}
.r-howto__links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}
.r-howto__links-label {
  color: var(--r-color-fg-secondary);
  font-size: 13px;
}
.r-howto__chip {
  padding: 4px 10px;
  border: 1px solid var(--r-color-brand-primary);
  border-radius: 999px;
  color: var(--r-color-fg);
  font-size: 13px;
  text-decoration: none;
}
.r-howto__chip:hover,
.r-howto__chip:focus-visible {
  background: color-mix(in srgb, var(--r-color-brand-primary) 18%, transparent);
}
.r-howto__plain {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
}
.r-howto__more {
  display: inline-block;
  margin-top: 12px;
  color: var(--r-color-brand-primary);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}
.r-howto__more:hover {
  text-decoration: underline;
}
.r-howto__subtitle {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 6px;
  font-size: 14px;
}
</style>
