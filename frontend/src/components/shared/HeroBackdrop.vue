<script setup lang="ts">
// HeroBackdrop: wide background art across the top of a details page, in the
// style of a media server's title page. With more than one image it
// crossfades to the next every few seconds (Settings › Interface › Backdrop
// rotation). It fades out at the bottom and darkens toward the left so the
// title and text over it stay readable. It sits behind the page content (the
// parent must be positioned and keep its content above z-index 1). Nothing
// renders without an image; images that fail to load are skipped.
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useUISettings } from "@/composables/useUISettings";
import { useWebpSupport } from "@/composables/useWebpSupport";

const props = defineProps<{
  srcs: string[];
  /** Fill the parent instead of a fixed viewport band (header strips). */
  fill?: boolean;
}>();

const { toWebp } = useWebpSupport();
const { backdropInterval, disableAnimations } = useUISettings();

const failed = ref(new Set<string>());
const usable = computed(() => props.srcs.filter((s) => !failed.value.has(s)));

// Two stacked layers; the active one is visible, the other loads the next.
const layers = ref<[string | null, string | null]>([null, null]);
const active = ref<0 | 1>(0);
const loaded = ref<[boolean, boolean]>([false, false]);
let index = 0;
let timer: ReturnType<typeof setInterval> | null = null;

function show(src: string | null) {
  if (!src) return;
  if (layers.value[active.value] === null) {
    layers.value[active.value] = src;
    return;
  }
  const next = active.value === 0 ? 1 : 0;
  loaded.value[next] = false;
  layers.value[next] = src;
}

function onLoad(layer: 0 | 1) {
  loaded.value[layer] = true;
  active.value = layer;
}

function onError(layer: 0 | 1) {
  const src = layers.value[layer];
  if (src) failed.value = new Set([...failed.value, src]);
  layers.value[layer] = null;
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

function start() {
  stop();
  const seconds = Number(backdropInterval.value) || 0;
  if (seconds <= 0 || usable.value.length < 2) return;
  timer = setInterval(() => {
    const list = usable.value;
    if (list.length < 2) return;
    index = (index + 1) % list.length;
    show(list[index] ?? null);
  }, seconds * 1000);
}

watch(
  () => props.srcs.join("|"),
  () => {
    index = 0;
    failed.value = new Set();
    layers.value = [null, null];
    loaded.value = [false, false];
    active.value = 0;
    show(usable.value[0] ?? null);
    start();
  },
  { immediate: true },
);
watch(backdropInterval, start);
onBeforeUnmount(stop);
</script>

<template>
  <div
    v-if="usable.length"
    class="r-hero"
    :class="{ 'r-hero--fill': fill, 'r-hero--still': disableAnimations }"
    aria-hidden="true"
  >
    <template v-for="layer in [0, 1] as const" :key="layer">
      <img
        v-if="layers[layer]"
        class="r-hero__img"
        :class="{
          'r-hero__img--on': loaded[layer] && active === layer,
        }"
        :src="toWebp(layers[layer]!)"
        alt=""
        decoding="async"
        @load="onLoad(layer)"
        @error="onError(layer)"
      />
    </template>
    <div class="r-hero__shade" />
  </div>
</template>

<style scoped>
.r-hero {
  position: absolute;
  inset: 0 0 auto 0;
  height: min(72vh, 720px);
  z-index: 1;
  pointer-events: none;
  overflow: hidden;
  /* Fade the whole band (image and shade) into the page. */
  -webkit-mask-image: linear-gradient(to bottom, #000 40%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 40%, transparent 100%);
}
.r-hero--fill {
  inset: 0;
  height: auto;
}
.r-hero__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
  opacity: 0;
  transition: opacity 1.4s ease;
}
.r-hero__img--on {
  opacity: 0.55;
}
.r-hero--still .r-hero__img {
  transition: none;
}
.r-hero__shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgb(0 0 0 / 0.55) 0%,
    rgb(0 0 0 / 0.25) 45%,
    transparent 75%
  );
}
:global(.r-light) .r-hero__img--on {
  opacity: 0.35;
}
:global(.r-light) .r-hero__shade {
  background: linear-gradient(
    90deg,
    rgb(255 255 255 / 0.6) 0%,
    rgb(255 255 255 / 0.2) 50%,
    transparent 80%
  );
}
</style>
