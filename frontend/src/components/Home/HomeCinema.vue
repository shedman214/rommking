<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { GameCard } from "@/components/GameCard";
import GameCover from "@/components/shared/GameCover.vue";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { RButton } from "@/lib";
import { ROUTES } from "@/plugins/router";
import type { SimpleRom } from "@/stores/roms";
import { resolveHomeLayout, type HomeLayout } from "./homeLayout";

const props = defineProps<{ roms: readonly SimpleRom[] }>();
const emit = defineEmits<{ layout: [HomeLayout] }>();
const { t } = useI18n();
const legacyCinema = useUserLocalStorage("settings.homeCinema", false);
const savedLayout = useUserLocalStorage("settings.homeLayout", "");
const layout = computed(() =>
  resolveHomeLayout(savedLayout.value, legacyCinema.value),
);
watch(layout, (value) => emit("layout", value), { immediate: true });

const layoutOptions = [
  {
    id: "classic",
    icon: "mdi-view-dashboard-outline",
    label: "home.layout-classic",
  },
  {
    id: "cinema",
    icon: "mdi-movie-open-outline",
    label: "home.layout-cinema",
  },
  {
    id: "cover-flow",
    icon: "mdi-view-carousel-outline",
    label: "home.layout-cover-flow",
  },
  {
    id: "handheld",
    icon: "mdi-gamepad-variant-outline",
    label: "home.layout-handheld",
  },
] as const;
const index = ref(0);
const featured = computed(() => props.roms[index.value] ?? null);
const backdrop = computed(
  () =>
    featured.value?.media_urls.fanart ??
    featured.value?.merged_screenshots[0] ??
    null,
);
const failedBackdrop = ref<string | null>(null);
watch(backdrop, () => (failedBackdrop.value = null));
watch(
  () => props.roms.length,
  (length) => {
    if (index.value >= length) index.value = 0;
  },
);

const flowTrack = ref<HTMLElement | null>(null);
const flowItems = computed(() => {
  const count = props.roms.length;
  const size = Math.min(5, count);
  const first = index.value - Math.floor(size / 2);
  return Array.from({ length: size }, (_, offset) => {
    const position = (first + offset + count) % count;
    return {
      rom: props.roms[position]!,
      side: offset - Math.floor(size / 2),
    };
  });
});

watch(
  [layout, index],
  async () => {
    await nextTick();
    const track = flowTrack.value;
    const current = track?.querySelector<HTMLElement>("[data-current='true']");
    if (track && current) {
      track.scrollLeft =
        current.offsetLeft + current.offsetWidth / 2 - track.clientWidth / 2;
    }
  },
  { immediate: true },
);

function step(delta: number) {
  const count = props.roms.length;
  if (count > 0) index.value = (index.value + delta + count) % count;
}
</script>

<template>
  <section class="r-home-cinema">
    <div class="r-home-cinema__nav r-home-cinema__toolbar">
      <RButton
        v-for="option in layoutOptions"
        :key="option.id"
        :prepend-icon="option.icon"
        variant="text"
        :color="layout === option.id ? 'primary' : undefined"
        :aria-pressed="layout === option.id"
        @click="savedLayout = option.id"
      >
        {{ t(option.label) }}
      </RButton>
      <template
        v-if="
          (layout === 'cinema' || layout === 'cover-flow') && roms.length > 1
        "
      >
        <RButton
          icon="mdi-chevron-left"
          variant="text"
          :aria-label="t('home.widget-anniversaries-prev')"
          @click="step(-1)"
        />
        <RButton
          icon="mdi-chevron-right"
          variant="text"
          :aria-label="t('home.widget-anniversaries-next')"
          @click="step(1)"
        />
      </template>
    </div>
    <div v-if="layout === 'cinema' && featured" class="r-home-cinema__nav">
      <RouterLink
        :key="featured.id"
        :to="{ name: ROUTES.ROM, params: { rom: featured.id } }"
        class="r-home-cinema__hero"
        data-focus-key="home-cinema-featured"
      >
        <img
          v-if="backdrop && failedBackdrop !== backdrop"
          class="r-home-cinema__backdrop"
          :src="backdrop"
          alt=""
          @error="failedBackdrop = backdrop"
        />
        <div class="r-home-cinema__shade" />
        <div class="r-home-cinema__copy">
          <span>{{ featured.platform_display_name }}</span>
          <h2>{{ featured.name || featured.fs_name }}</h2>
          <span class="r-home-cinema__details">{{ t("common.details") }}</span>
        </div>
        <GameCover
          :rom="featured"
          :title="featured.name || featured.fs_name"
          :identified="featured.is_identified"
          force-style="cover_path"
          class="r-home-cinema__cover"
        />
      </RouterLink>
    </div>
    <div v-if="layout === 'cover-flow' && featured" class="r-home-cinema__flow">
      <div ref="flowTrack" class="r-home-cinema__nav r-home-cinema__flow-track">
        <div
          v-for="item in flowItems"
          :key="item.rom.id"
          :data-current="item.side === 0"
          class="r-home-cinema__flow-item"
          :class="{
            'r-home-cinema__flow-item--left': item.side < 0,
            'r-home-cinema__flow-item--right': item.side > 0,
          }"
        >
          <GameCard :rom="item.rom" size="lg" />
        </div>
      </div>
      <h2>{{ featured.name || featured.fs_name }}</h2>
    </div>
  </section>
</template>

<style scoped>
.r-home-cinema {
  margin: 0 var(--r-row-pad) var(--r-space-2);
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
}

.r-home-cinema__toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--r-space-1);
}

.r-home-cinema__hero {
  display: flex;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  align-items: center;
  gap: var(--r-space-6);
  min-height: clamp(220px, 30vw, 420px);
  padding: clamp(20px, 4vw, 60px);
  background: var(--r-color-bg-elevated);
  color: var(--r-color-fg);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  text-decoration: none;
}

.r-home-cinema__hero:focus-visible {
  outline: 2px solid var(--r-color-brand-primary);
  outline-offset: 2px;
}

.r-home-cinema__backdrop,
.r-home-cinema__shade {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
  pointer-events: none;
}

.r-home-cinema__backdrop {
  object-fit: cover;
  object-position: center;
}

.r-home-cinema__shade {
  background: linear-gradient(
    90deg,
    var(--r-color-bg-elevated) 15%,
    var(--r-color-bg-elevated) 40%,
    color-mix(in srgb, var(--r-color-bg-elevated) 45%, transparent)
  );
}

.r-home-cinema__copy {
  display: flex;
  flex-direction: column;
  gap: var(--r-space-2);
  flex: 1 1 auto;
  min-width: 0;
}

.r-home-cinema__copy h2 {
  font-size: clamp(26px, 4vw, 54px);
  line-height: 1.1;
  margin: 0;
  overflow-wrap: anywhere;
}

.r-home-cinema__details {
  align-self: flex-start;
  padding: var(--r-space-2) var(--r-space-4);
  border-radius: var(--r-radius-md);
  border: 1px solid var(--r-color-brand-primary);
  color: var(--r-color-fg);
  background: var(--r-color-bg-elevated);
}

.r-home-cinema__cover {
  width: clamp(96px, 17vw, 220px);
  flex-shrink: 0;
}

.r-home-cinema__flow {
  overflow: hidden;
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-lg);
  background: var(--r-color-bg-elevated);
  text-align: center;
}

.r-home-cinema__flow h2 {
  margin: 0 var(--r-space-4) var(--r-space-4);
  font-size: var(--r-font-size-lg);
}

.r-home-cinema__flow-track {
  position: relative;
  display: flex;
  justify-content: safe center;
  gap: var(--r-space-2);
  overflow-x: auto;
  padding: var(--r-space-6);
  perspective: 1200px;
}

.r-home-cinema__flow-item {
  flex: 0 0 auto;
}

.r-home-cinema__flow-item--left {
  transform: rotateY(20deg) scale(0.88);
}

.r-home-cinema__flow-item--right {
  transform: rotateY(-20deg) scale(0.88);
}

.r-home-cinema__flow-item[data-current="true"] {
  transform: scale(1.08);
  z-index: 1;
}

.r-home-cinema__flow-item:focus-within {
  transform: none;
  z-index: 2;
}

html[data-bp~="xs"] .r-home-cinema__hero {
  min-height: 180px;
  gap: var(--r-space-3);
  padding: var(--r-space-4);
}

html[data-bp~="xs"] .r-home-cinema__shade {
  background: linear-gradient(
    90deg,
    var(--r-color-bg-elevated) 45%,
    color-mix(in srgb, var(--r-color-bg-elevated) 70%, transparent)
  );
}
</style>
