<script setup lang="ts">
// HeroBackdrop: a wide background image across the top of a details page,
// in the style of a media server's title page. It fades out at the bottom
// and darkens toward the left so the title and text over it stay readable.
// It sits behind the page content (the parent must be positioned and keep
// its content above z-index 1). Nothing renders without an image, and an
// image that fails to load hides itself.
import { ref, watch } from "vue";
import { useWebpSupport } from "@/composables/useWebpSupport";

const props = defineProps<{
  src: string | null | undefined;
  /** Fill the parent instead of a fixed viewport band (header strips). */
  fill?: boolean;
}>();

const { toWebp } = useWebpSupport();
const failed = ref(false);
const loaded = ref(false);
watch(
  () => props.src,
  () => {
    failed.value = false;
    loaded.value = false;
  },
);
</script>

<template>
  <div
    v-if="src && !failed"
    class="r-hero"
    :class="{ 'r-hero--loaded': loaded, 'r-hero--fill': fill }"
    aria-hidden="true"
  >
    <img
      class="r-hero__img"
      :src="toWebp(src)"
      alt=""
      decoding="async"
      @load="loaded = true"
      @error="failed = true"
    />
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
  opacity: 0;
  transition: opacity 0.6s ease;
}
.r-hero--loaded {
  opacity: 1;
}
.r-hero--fill {
  inset: 0;
  height: auto;
}
.r-hero__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
  opacity: 0.55;
  -webkit-mask-image: linear-gradient(to bottom, #000 45%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 45%, transparent 100%);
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
:global(.r-light) .r-hero__img {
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
