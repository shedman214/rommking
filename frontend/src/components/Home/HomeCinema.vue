<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import GameCover from "@/components/shared/GameCover.vue";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { RButton } from "@/lib";
import { ROUTES } from "@/plugins/router";
import type { SimpleRom } from "@/stores/roms";

const props = defineProps<{ roms: readonly SimpleRom[] }>();
const { t } = useI18n();
const cinema = useUserLocalStorage("settings.homeCinema", false);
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

function step(delta: number) {
  const count = props.roms.length;
  if (count > 0) index.value = (index.value + delta + count) % count;
}
</script>

<template>
  <section class="r-home-cinema">
    <div class="r-home-cinema__nav r-home-cinema__toolbar">
      <RButton
        prepend-icon="mdi-view-dashboard-outline"
        variant="text"
        :color="cinema ? undefined : 'primary'"
        :aria-pressed="!cinema"
        @click="cinema = false"
      >
        {{ t("home.layout-classic") }}
      </RButton>
      <RButton
        prepend-icon="mdi-movie-open-outline"
        variant="text"
        :color="cinema ? 'primary' : undefined"
        :aria-pressed="cinema"
        @click="cinema = true"
      >
        {{ t("home.layout-cinema") }}
      </RButton>
      <template v-if="cinema && roms.length > 1">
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
    <div v-if="cinema && featured" class="r-home-cinema__nav">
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
