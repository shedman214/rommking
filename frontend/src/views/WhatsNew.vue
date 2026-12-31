<script setup lang="ts">
// WhatsNew (rommking): every RomKing release, newest first, like Sonarr's
// and Radarr's Updates page: whether this page runs the latest build, the
// installed release marked, and each release's New, Changed and Fixed lists.
// Reading the page counts as acknowledging the notes, so the popup that
// follows an update doesn't show them again. A release can bring an emoji,
// pictures and links to the page or Guide section it is about.
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { usePageTitle } from "@/composables/usePageTitle";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { RButton, RIcon, RSpinner } from "@/lib";
import {
  fetchReleases,
  type RomkingRelease,
  serverHasNewBuild,
} from "@/utils/rommkingReleases";

const { t, locale } = useI18n();
usePageTitle(() => t("common.release-notes"));
const lastSeen = useUserLocalStorage<string>("romking:release-seen", "");

const releases = ref<RomkingRelease[]>([]);
const loading = ref(true);
const failed = ref(false);
const newer = ref(false);

const sections = [
  { key: "new", emoji: "✨", label: "common.release-notes-new" },
  { key: "changed", emoji: "🔄", label: "common.release-notes-changed" },
  { key: "fixed", emoji: "🔧", label: "common.release-notes-fixed" },
] as const;

const latestId = computed(() => releases.value[0]?.id ?? "");

function formatDate(date: string) {
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(locale.value.replace("_", "-"), {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

onMounted(async () => {
  try {
    releases.value = await fetchReleases();
    newer.value = await serverHasNewBuild().catch(() => false);
    if (latestId.value && !newer.value) lastSeen.value = latestId.value;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
});

function reload() {
  window.location.reload();
}
</script>

<template>
  <div class="r-wn">
    <header class="r-wn__head">
      <h1>{{ t("common.release-notes") }}</h1>
      <p class="r-wn__sub">{{ t("common.release-notes-intro") }}</p>
    </header>

    <div v-if="loading" class="r-wn__loading"><RSpinner /></div>
    <p v-else-if="failed" class="r-wn__status" role="status">
      <RIcon icon="mdi-alert-circle-outline" size="22" />
      {{ t("common.release-notes-unavailable") }}
    </p>
    <template v-else>
      <div
        class="r-wn__status"
        :class="{ 'r-wn__status--newer': newer }"
        role="status"
      >
        <RIcon
          :icon="newer ? 'mdi-arrow-up-circle' : 'mdi-check-circle'"
          size="26"
          class="r-wn__status-icon"
        />
        <span>{{
          t(
            newer
              ? "common.release-notes-newer"
              : "common.release-notes-latest",
          )
        }}</span>
        <RButton
          v-if="newer"
          variant="flat"
          color="primary"
          size="small"
          prepend-icon="mdi-refresh"
          @click="reload"
        >
          {{ t("common.release-notes-reload-now") }}
        </RButton>
      </div>

      <article
        v-for="(release, index) in releases"
        :key="release.id"
        class="r-wn__release"
      >
        <h2 class="r-wn__title">
          <span>
            <span v-if="release.emoji" aria-hidden="true" class="r-wn__emoji">{{
              release.emoji
            }}</span>
            {{ release.title }}
          </span>
          <span class="r-wn__date">– {{ formatDate(release.date) }}</span>
          <span v-if="index === 0 && !newer" class="r-wn__installed">
            {{ t("common.release-notes-installed") }}
          </span>
        </h2>
        <template v-for="section in sections" :key="section.key">
          <section v-if="release[section.key]?.length" class="r-wn__section">
            <h3>
              <span aria-hidden="true">{{ section.emoji }}</span>
              {{ t(section.label) }}
            </h3>
            <ul>
              <li v-for="(line, i) in release[section.key]" :key="i">
                {{ line }}
              </li>
            </ul>
          </section>
        </template>
        <div v-if="release.images?.length" class="r-wn__images">
          <a
            v-for="image in release.images"
            :key="image.src"
            :href="image.src"
            target="_blank"
            rel="noopener"
            class="r-wn__image"
          >
            <img :src="image.src" :alt="image.alt" loading="lazy" />
          </a>
        </div>
        <nav v-if="release.links?.length" class="r-wn__links">
          <RouterLink
            v-for="link in release.links"
            :key="link.to"
            :to="link.to"
            class="r-wn__link"
          >
            {{ link.label }}
            <RIcon icon="mdi-arrow-right" size="16" />
          </RouterLink>
        </nav>
      </article>
    </template>
  </div>
</template>

<style scoped>
.r-wn {
  padding: 24px var(--r-row-pad, 24px) 40px;
  max-width: 1100px;
  margin: 0 auto;
}

.r-wn__head {
  margin-bottom: 16px;
}

.r-wn__head h1 {
  margin: 0;
  font-size: 26px;
}

.r-wn__sub {
  margin: 4px 0 0;
  color: var(--r-color-fg-secondary);
}

.r-wn__loading {
  display: grid;
  place-items: center;
  min-height: 160px;
}

.r-wn__status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin: 0 0 20px;
  font-size: var(--r-font-size-lg, 18px);
}

.r-wn__status-icon {
  color: var(--r-color-success);
}

.r-wn__status--newer .r-wn__status-icon {
  color: var(--r-color-brand-primary);
}

.r-wn__release {
  margin-bottom: 24px;
}

.r-wn__title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--r-color-border);
  font-size: 20px;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.r-wn__date {
  color: var(--r-color-fg-secondary);
  font-size: 15px;
}

.r-wn__installed {
  align-self: center;
  padding: 1px 6px;
  border-radius: 3px;
  border: 1px solid var(--r-color-success);
  color: var(--r-color-success);
  background: color-mix(in srgb, var(--r-color-success) 16%, transparent);
  font-size: 12px;
  font-weight: 600;
}

.r-wn__section {
  margin-bottom: 12px;
}

.r-wn__section h3 {
  margin: 0 0 4px;
  font-size: 15px;
  font-weight: 600;
}

.r-wn__section ul {
  margin: 0;
  padding-left: 20px;
}

.r-wn__emoji {
  margin-right: 4px;
}

.r-wn__images {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
  gap: 12px;
  margin: 12px 0;
}

.r-wn__image {
  display: block;
  max-width: 640px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--r-color-border);
}

.r-wn__image img {
  display: block;
  width: 100%;
  height: auto;
}

.r-wn__links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.r-wn__link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 36px;
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid var(--r-color-border);
  color: var(--r-color-brand-primary);
  text-decoration: none;
  font-size: 14px;
}

.r-wn__link:hover,
.r-wn__link:focus-visible {
  background: color-mix(in srgb, var(--r-color-brand-primary) 12%, transparent);
}

.r-wn__section li {
  margin: 2px 0;
  color: var(--r-color-fg-secondary);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
</style>
