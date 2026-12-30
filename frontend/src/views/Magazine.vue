<script setup lang="ts">
import { useEventListener, useIntervalFn } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { GamingNewsSource } from "@/__generated__";
import { usePageTitle } from "@/composables/usePageTitle";
import { RButton, RIcon, RSpinner } from "@/lib";
import gamingNewsApi from "@/services/api/gamingNews";
import { toBrowserLocale } from "@/utils";
import { withClock } from "@/utils/clock";

const { t, locale } = useI18n();
usePageTitle(() => t("magazine.title"));

const sources = ref<GamingNewsSource[]>([]);
const loading = ref(false);
const error = ref(false);
const magazineUrl = "https://news.retroachievements.org/";
const magazineIssue = computed(() =>
  sources.value
    .find((source) => source.id === "retro")
    ?.articles.find((article) => /\bRANews\b/i.test(article.title)),
);

async function refresh() {
  if (loading.value) return;
  loading.value = true;
  error.value = false;
  try {
    sources.value = await gamingNewsApi.getNews();
  } catch {
    error.value = true;
  } finally {
    loading.value = false;
  }
}

function refreshVisible() {
  if (!document.hidden) void refresh();
}

onMounted(refresh);
useIntervalFn(refreshVisible, 60_000);
useEventListener(document, "visibilitychange", refreshVisible);

function dateLabel(timestamp: string) {
  return new Date(timestamp).toLocaleString(
    toBrowserLocale(locale.value),
    withClock({ dateStyle: "medium", timeStyle: "short" }),
  );
}
</script>

<template>
  <main class="r-press">
    <header class="r-press__masthead">
      <div>
        <h1>{{ t("magazine.title") }}</h1>
        <p>{{ t("magazine.subtitle") }}</p>
      </div>
      <RButton variant="outlined" :disabled="loading" @click="refresh">
        <RIcon icon="mdi-refresh" />
        {{ t("magazine.refresh") }}
      </RButton>
    </header>

    <section class="r-press__edition">
      <div class="r-press__edition-mark" aria-hidden="true">
        <RIcon icon="mdi-book-open-page-variant-outline" size="64" />
      </div>
      <div class="r-press__edition-copy">
        <h2>RANews</h2>
        <p>{{ t("magazine.latest-issue") }}</p>
        <a
          v-if="magazineIssue"
          :href="magazineIssue.url"
          target="_blank"
          rel="noopener noreferrer"
          class="r-press__issue"
        >
          {{ magazineIssue.title }}
        </a>
      </div>
      <a
        :href="magazineUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="r-press__magazine-link"
      >
        {{ t("magazine.open-magazine") }}
        <RIcon icon="mdi-open-in-new" size="18" />
      </a>
    </section>

    <p v-if="error" role="alert" class="r-press__notice">
      {{ t("magazine.load-error") }}
    </p>
    <div v-if="loading && !sources.length" class="r-press__loading">
      <RSpinner />
    </div>

    <div v-if="sources.length" class="r-press__grid">
      <section
        v-for="source in sources"
        :key="source.id"
        class="r-press__source"
      >
        <header class="r-press__source-head">
          <h2>
            <a :href="source.website" target="_blank" rel="noopener noreferrer">
              {{ source.name }}
              <RIcon icon="mdi-open-in-new" size="14" />
            </a>
          </h2>
          <p v-if="source.fetched_at">
            {{ t("magazine.updated", { date: dateLabel(source.fetched_at) }) }}
          </p>
        </header>
        <p v-if="source.stale" class="r-press__notice">
          {{
            t(
              source.articles.length
                ? "magazine.stale"
                : "magazine.unavailable",
            )
          }}
        </p>
        <p v-else-if="!source.articles.length">{{ t("magazine.empty") }}</p>
        <ul v-if="source.articles.length" class="r-press__headlines">
          <li v-for="article in source.articles" :key="article.url">
            <a :href="article.url" target="_blank" rel="noopener noreferrer">
              <span>{{ article.title }}</span>
              <time
                v-if="article.published_at"
                :datetime="article.published_at"
              >
                {{ dateLabel(article.published_at) }}
              </time>
            </a>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>

<style scoped>
.r-press {
  max-width: 1180px;
  margin: 0 auto;
  padding: 24px;
  color: var(--r-color-fg);
}
.r-press__masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  border-bottom: 3px solid var(--r-color-brand-primary);
  padding-bottom: 16px;
}
.r-press h1,
.r-press h2,
.r-press p {
  margin: 0;
  overflow-wrap: anywhere;
}
.r-press h1 {
  font-size: clamp(2rem, 5vw, 3.5rem);
  line-height: 1.1;
  letter-spacing: -0.04em;
}
.r-press p,
.r-press time {
  color: var(--r-color-fg-muted);
}
.r-press__edition {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 18px;
  margin: 20px 0;
  padding: 20px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 12px;
  background: var(--r-color-panel);
}
.r-press__edition-mark {
  display: grid;
  place-items: center;
  flex: 0 0 100px;
  height: 112px;
  background: var(--r-color-surface);
  border: 1px solid var(--r-color-panel-border);
  border-radius: 8px;
  color: var(--r-color-brand-primary);
}
.r-press__edition-copy {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 8px;
}
.r-press__edition h2 {
  font-size: 1.8rem;
}
.r-press a {
  color: inherit;
  text-decoration: none;
}
.r-press a:hover {
  text-decoration: underline;
}
.r-press__issue {
  color: var(--r-color-brand-primary) !important;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.r-press__magazine-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 14px;
  border: 1px solid var(--r-color-brand-primary);
  border-radius: 8px;
}
.r-press__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr));
  align-items: start;
  gap: 16px;
}
.r-press__source {
  min-width: 0;
  padding: 16px;
  background: var(--r-color-panel);
  border: 1px solid var(--r-color-panel-border);
  border-radius: 10px;
}
.r-press__source-head {
  padding-bottom: 12px;
  border-bottom: 2px solid var(--r-color-brand-primary);
}
.r-press__source-head h2 {
  font-size: 1.35rem;
}
.r-press__source-head p,
.r-press time {
  font-size: 0.8rem;
}
.r-press__headlines {
  list-style: none;
  margin: 0;
  padding: 0;
}
.r-press__headlines li + li {
  border-top: 1px solid var(--r-color-panel-border);
}
.r-press__headlines a {
  display: grid;
  gap: 4px;
  min-height: 44px;
  padding: 12px 0;
  overflow-wrap: anywhere;
  font-weight: 500;
}
.r-press__headlines li:first-child a {
  font-size: 1.14rem;
  font-weight: 700;
}
.r-press__notice {
  margin: 12px 0 !important;
}
.r-press__loading {
  display: flex;
  justify-content: center;
  padding: 24px;
}
html[data-bp~="xs"] .r-press {
  padding: 12px;
}
html[data-bp~="xs"] .r-press__edition {
  padding: 12px;
}
html[data-bp~="xs"] .r-press__edition-mark {
  flex-basis: 68px;
  height: 86px;
}
html[data-bp~="xs"] .r-press__magazine-link {
  width: 100%;
  justify-content: center;
}
</style>
