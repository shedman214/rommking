<script setup lang="ts">
// HowToPlay (rommking): a short "how to play" card on the game page: the
// basics every game shares, plus a note for platforms that play differently
// (mouse-driven ScummVM games, touch screens, arcade coins, multi-disc).
import { computed } from "vue";
import { RIcon } from "@/lib";

const props = defineProps<{ platformSlug: string | null | undefined }>();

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
  psx: [
    "Multi-disc game? Use Swap disc on the stream bar when the game asks for the next disc.",
  ],
  ps2: [
    "Multi-disc game? Use Swap disc on the stream bar when the game asks for the next disc.",
  ],
  dc: ["Analog stick and triggers work best with a controller."],
  n64: ["Analog stick works best with a controller."],
  wii: ["The pointer follows your mouse or right stick."],
};

const notes = computed(() => PLATFORM_NOTES[props.platformSlug ?? ""] ?? []);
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
</style>
