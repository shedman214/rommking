<script setup lang="ts">
import { useEventListener, useIntervalFn } from "@vueuse/core";
import { computed, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { GamingNewsArticle, GamingNewsSource } from "@/__generated__";
import { usePageTitle } from "@/composables/usePageTitle";
import { RButton, RIcon, RSpinner } from "@/lib";
import gamingNewsApi from "@/services/api/gamingNews";
import storePlatforms from "@/stores/platforms";
import { toBrowserLocale } from "@/utils";
import { withClock } from "@/utils/clock";
import { FUN_FACTS, factsForWeek } from "./magazine/funFacts";

const { t, locale } = useI18n();
usePageTitle(() => t("magazine.title"));

const sources = ref<GamingNewsSource[]>([]);
const loading = ref(false);
const error = ref(false);
const magazineUrl = "https://news.retroachievements.org/";
const RANEWS = /\bRANews\b/i;

const magazineIssue = computed(() =>
  sources.value
    .find((source) => source.id === "retro")
    ?.articles.find((article) => RANEWS.test(article.title)),
);
// "November 2026 RANews" -> "November 2026"; the cover shows the issue name.
const issueName = computed(
  () =>
    magazineIssue.value?.title
      .replace(RANEWS, "")
      .replace(/\s+/g, " ")
      .trim() || "",
);

const PUBLISHER_STYLE: Record<string, { emoji: string; tone: string }> = {
  retro: { emoji: "🏆", tone: "var(--r-color-provider-retroachievements)" },
  "game-informer": { emoji: "📘", tone: "var(--r-color-romm-red)" },
  ign: { emoji: "🎮", tone: "var(--r-color-danger)" },
  "pc-gamer": { emoji: "🖥️", tone: "var(--r-color-romm-blue)" },
};
function publisherStyle(id: string) {
  return (
    PUBLISHER_STYLE[id] ?? {
      emoji: "📰",
      tone: "var(--r-color-brand-primary)",
    }
  );
}

// Picture-less stories get a pixel tile whose emoji follows the headline.
const TOPIC_EMOJI: [RegExp, string][] = [
  [RANEWS, "📰"],
  [/\b(new sets?|achievement|badge|leaderboard|mastery)\b/i, "🏆"],
  [/\b(weekly topic|event|board|bounty)\b/i, "🗓️"],
  [/\b(christmas|holiday)\b/i, "🎄"],
  [/\b(update|patch|raweb)\b/i, "🛠️"],
  [/\b(review|preview)\b/i, "⭐"],
  [/\b(deal|sale|\$\d)/i, "💸"],
  [/\b(team|moderation|community)\b/i, "👾"],
];
function topicEmoji(title: string) {
  return TOPIC_EMOJI.find(([pattern]) => pattern.test(title))?.[1] ?? "🕹️";
}

// Images come from publisher servers; one that fails falls back to the tile.
const brokenImages = reactive(new Set<string>());
function pictureOf(article: GamingNewsArticle) {
  const url = article.image_url;
  return url && !brokenImages.has(url) ? url : null;
}
function markBroken(url: string | null | undefined) {
  if (url) brokenImages.add(url);
}

const ticker = computed(() =>
  sources.value
    .flatMap((source) =>
      source.articles.slice(0, 3).map((article) => ({
        ...article,
        emoji: publisherStyle(source.id).emoji,
      })),
    )
    .sort(
      (a, b) =>
        Date.parse(b.published_at ?? "") - Date.parse(a.published_at ?? "") ||
        0,
    )
    .slice(0, 10),
);

// The cover story: the newest picture-led headline from any publisher.
const coverStory = computed(() => {
  const pictured = sources.value.flatMap((source) =>
    source.articles
      .filter((article) => article.image_url && !RANEWS.test(article.title))
      .map((article) => ({ ...article, source })),
  );
  pictured.sort(
    (a, b) =>
      Date.parse(b.published_at ?? "") - Date.parse(a.published_at ?? ""),
  );
  return pictured[0] ?? null;
});
// Give each publisher a headline before taking another from the same feed.
const coverLines = computed(() => {
  const seen = new Set([coverStory.value?.url]);
  const queues = sources.value.map((source) => ({
    source,
    articles: source.articles.filter((article) => !seen.has(article.url)),
  }));
  const lines: { source: GamingNewsSource; article: GamingNewsArticle }[] = [];
  for (let i = 0; queues.some(({ articles }) => i < articles.length); i++) {
    for (const { source, articles } of queues) {
      const article = articles[i];
      if (!article || seen.has(article.url)) continue;
      seen.add(article.url);
      lines.push({ source, article });
      if (lines.length === 5) return lines;
    }
  }
  return lines;
});

const FRESH_MS = 6 * 60 * 60 * 1000;
function isFresh(article: GamingNewsArticle) {
  const at = Date.parse(article.published_at ?? "");
  return Number.isFinite(at) && Date.now() - at < FRESH_MS;
}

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

// "Did you know?": three facts about consoles and games in this library,
// the same for everyone all week and new each Monday (UTC).
const platformsStore = storePlatforms();
const today = ref(new Date());
useIntervalFn(() => (today.value = new Date()), 60 * 60 * 1000);
const platformNames = computed(
  () =>
    new Map(
      platformsStore.filledPlatforms.map((p) => [p.slug, p.display_name]),
    ),
);
const funFacts = computed(() =>
  factsForWeek(FUN_FACTS, new Set(platformNames.value.keys()), today.value).map(
    (fact) => ({
      ...fact,
      platformName: platformNames.value.get(fact.platform) ?? fact.platform,
      videoUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(fact.video)}`,
    }),
  ),
);

function dateLabel(timestamp: string) {
  return new Date(timestamp).toLocaleString(
    toBrowserLocale(locale.value),
    withClock({ dateStyle: "medium", timeStyle: "short" }),
  );
}
</script>

<template>
  <div class="r-press">
    <header class="r-press__masthead">
      <div class="r-press__masthead-copy">
        <p class="r-press__kicker" aria-hidden="true">
          <span class="r-press__blink">▶</span> PRESS START
        </p>
        <h1>{{ t("magazine.title") }}</h1>
        <p class="r-press__subtitle">
          <span aria-hidden="true">🕹️ </span>{{ t("magazine.subtitle") }}
        </p>
      </div>
      <RButton
        variant="outlined"
        class="r-press__refresh"
        :disabled="loading"
        @click="refresh"
      >
        <RIcon icon="mdi-refresh" :class="{ 'r-press__spin': loading }" />
        {{ t("magazine.refresh") }}
      </RButton>
    </header>

    <div v-if="ticker.length" class="r-press__ticker">
      <span class="r-press__ticker-label">
        <span aria-hidden="true">⚡</span> {{ t("magazine.breaking") }}
      </span>
      <div class="r-press__ticker-window">
        <ul class="r-press__ticker-track">
          <li v-for="item in ticker" :key="item.url">
            <a :href="item.url" target="_blank" rel="noopener noreferrer">
              <span aria-hidden="true">{{ item.emoji }}</span>
              {{ item.title }}
            </a>
          </li>
        </ul>
      </div>
    </div>

    <section
      v-if="coverStory"
      class="r-press__cover-story"
      :class="{ 'r-press__cover-story--wide': coverLines.length < 3 }"
    >
      <a
        :href="coverStory.url"
        target="_blank"
        rel="noopener noreferrer"
        class="r-press__cover-story-link"
        :style="{
          '--r-press-tone': publisherStyle(coverStory.source.id).tone,
        }"
      >
        <img
          v-if="pictureOf(coverStory)"
          :src="pictureOf(coverStory) ?? undefined"
          alt=""
          referrerpolicy="no-referrer"
          @error="markBroken(coverStory?.image_url)"
        />
        <span class="r-press__cover-story-shade" aria-hidden="true" />
        <span class="r-press__burst r-press__burst--hot" aria-hidden="true">
          {{ t("magazine.sticker-hot") }}
        </span>
        <span class="r-press__cover-story-copy">
          <span class="r-press__cover-story-label">
            <span aria-hidden="true">⭐ </span>{{ t("magazine.cover-story") }} ·
            {{ coverStory.source.name }}
          </span>
          <span class="r-press__cover-story-title">{{ coverStory.title }}</span>
          <span v-if="coverStory.summary" class="r-press__cover-story-summary">
            {{ coverStory.summary }}
          </span>
        </span>
      </a>
      <ol v-if="coverLines.length" class="r-press__cover-lines">
        <li
          v-for="line in coverLines"
          :key="line.article.url"
          :style="{ '--r-press-tone': publisherStyle(line.source.id).tone }"
        >
          <a :href="line.article.url" target="_blank" rel="noopener noreferrer">
            <span class="r-press__cover-line-badge" aria-hidden="true">
              {{ publisherStyle(line.source.id).emoji }}
            </span>
            <span>
              <span class="r-press__cover-line-source">
                {{ line.source.name }}
              </span>
              <span class="r-press__cover-line-title">
                {{ line.article.title }}
              </span>
            </span>
          </a>
        </li>
      </ol>
    </section>

    <section class="r-press__edition">
      <a
        class="r-press__cover"
        :href="magazineIssue?.url ?? magazineUrl"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="magazineIssue?.title ?? 'RANews'"
      >
        <img
          v-if="magazineIssue && pictureOf(magazineIssue)"
          :src="pictureOf(magazineIssue) ?? undefined"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
          @error="markBroken(magazineIssue?.image_url)"
        />
        <span class="r-press__cover-logo">RA<br />NEWS</span>
        <span class="r-press__cover-emoji" aria-hidden="true">🏆👾🎮</span>
        <span v-if="issueName" class="r-press__cover-issue">
          {{ issueName }}
        </span>
      </a>
      <div class="r-press__edition-copy">
        <h2><span aria-hidden="true">📖 </span>RANews</h2>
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
        <p v-if="magazineIssue?.summary" class="r-press__issue-summary">
          {{ magazineIssue.summary }}
        </p>
        <div class="r-press__edition-actions">
          <a
            v-if="magazineIssue"
            :href="magazineIssue.url"
            target="_blank"
            rel="noopener noreferrer"
            class="r-press__cta"
          >
            {{ t("magazine.read-issue") }}
            <RIcon icon="mdi-arrow-right" size="18" />
          </a>
          <a
            :href="magazineUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="r-press__magazine-link"
          >
            {{ t("magazine.open-magazine") }}
            <RIcon icon="mdi-open-in-new" size="18" />
          </a>
        </div>
      </div>
    </section>

    <section
      v-if="funFacts.length"
      class="r-press__facts"
      aria-labelledby="r-press-facts-title"
    >
      <header class="r-press__facts-head">
        <h2 id="r-press-facts-title">
          <span aria-hidden="true">🧠 </span>{{ t("magazine.facts-title") }}
        </h2>
        <p>{{ t("magazine.facts-note") }}</p>
      </header>
      <ul class="r-press__facts-list">
        <li v-for="fact in funFacts" :key="fact.id" class="r-press__fact">
          <span class="r-press__fact-emoji" aria-hidden="true">
            {{ fact.emoji }}
          </span>
          <p class="r-press__fact-tag">
            {{ fact.platformName }}
            <template v-if="fact.game"> · {{ fact.game }}</template>
          </p>
          <p class="r-press__fact-text">{{ fact.fact }}</p>
          <div class="r-press__fact-actions">
            <a
              :href="fact.link"
              target="_blank"
              rel="noopener noreferrer"
              class="r-press__fact-link"
            >
              <RIcon icon="mdi-book-open-variant" size="18" />
              {{ t("magazine.facts-read-more") }}
            </a>
            <a
              :href="fact.videoUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="r-press__fact-link"
            >
              <RIcon icon="mdi-youtube" size="18" />
              {{ t("magazine.facts-watch") }}
            </a>
          </div>
        </li>
      </ul>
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
        :style="{ '--r-press-tone': publisherStyle(source.id).tone }"
      >
        <header class="r-press__source-head">
          <span class="r-press__badge" aria-hidden="true">
            {{ publisherStyle(source.id).emoji }}
          </span>
          <div class="r-press__source-title">
            <h2>
              <a
                :href="source.website"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ source.name }}
                <RIcon icon="mdi-open-in-new" size="14" />
              </a>
            </h2>
            <p v-if="source.fetched_at">
              {{
                t("magazine.updated", { date: dateLabel(source.fetched_at) })
              }}
            </p>
          </div>
          <span
            v-if="!source.stale"
            class="r-press__led"
            :title="t('magazine.live')"
          >
            {{ t("magazine.live") }}
          </span>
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
          <li
            v-for="(article, index) in source.articles"
            :key="article.url"
            :class="{ 'r-press__story--lead': index === 0 }"
            class="r-press__story"
          >
            <a :href="article.url" target="_blank" rel="noopener noreferrer">
              <span class="r-press__thumb">
                <span
                  v-if="isFresh(article)"
                  class="r-press__burst r-press__burst--new"
                  aria-hidden="true"
                >
                  {{ t("magazine.sticker-new") }}
                </span>
                <img
                  v-if="pictureOf(article)"
                  :src="pictureOf(article) ?? undefined"
                  alt=""
                  loading="lazy"
                  referrerpolicy="no-referrer"
                  @error="markBroken(article.image_url)"
                />
                <span v-else class="r-press__tile" aria-hidden="true">
                  {{ topicEmoji(article.title) }}
                </span>
              </span>
              <span class="r-press__story-copy">
                <span class="r-press__story-title">{{ article.title }}</span>
                <span
                  v-if="index === 0 && article.summary"
                  class="r-press__story-summary"
                >
                  {{ article.summary }}
                </span>
                <time
                  v-if="article.published_at"
                  :datetime="article.published_at"
                >
                  {{ dateLabel(article.published_at) }}
                </time>
              </span>
            </a>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.r-press {
  --r-press-pixel: "Press Start 2P", ui-monospace, monospace;
  --r-press-glow: color-mix(
    in srgb,
    var(--r-color-brand-primary) 60%,
    transparent
  );
  max-width: 1240px;
  margin: 0 auto;
  padding: 24px;
  color: var(--r-color-fg);
}
.r-press h1,
.r-press h2,
.r-press p {
  margin: 0;
  overflow-wrap: anywhere;
}
.r-press a {
  color: inherit;
  text-decoration: none;
}
.r-press p,
.r-press time {
  color: var(--r-color-fg-muted);
}

/* Masthead: neon pixel title over CRT scanlines. */
.r-press__masthead {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  padding: 28px 24px 22px;
  overflow: hidden;
  border: 3px solid var(--r-color-brand-primary);
  border-radius: 4px;
  background:
    radial-gradient(
      120% 140% at 0% 0%,
      color-mix(in srgb, var(--r-color-brand-primary) 28%, transparent),
      transparent 60%
    ),
    radial-gradient(
      90% 120% at 100% 100%,
      color-mix(in srgb, var(--r-color-brand-accent) 24%, transparent),
      transparent 60%
    ),
    var(--r-color-panel);
  box-shadow:
    0 0 0 3px var(--r-color-bg),
    0 0 24px var(--r-press-glow);
}
.r-press__masthead::after,
.r-press__cover::after {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(
    to bottom,
    color-mix(in srgb, var(--r-color-fg) 7%, transparent) 0 1px,
    transparent 1px 3px
  );
}
.r-press__masthead-copy {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 10px;
  min-width: 0;
}
.r-press__kicker {
  font-family: var(--r-press-pixel);
  font-size: 0.65rem;
  letter-spacing: 0.15em;
  color: var(--r-color-brand-accent) !important;
}
.r-press__blink {
  animation: r-press-blink 1s steps(1) infinite;
}
.r-press h1 {
  font-family: var(--r-press-pixel);
  font-weight: 400;
  font-size: clamp(1.35rem, 4.4vw, 2.9rem);
  line-height: 1.25;
  text-transform: uppercase;
  color: var(--r-color-fg-heading);
  text-shadow:
    3px 3px 0 var(--r-color-brand-primary),
    0 0 18px var(--r-press-glow);
}
.r-press__subtitle {
  font-size: 1rem;
}
.r-press__refresh {
  position: relative;
  z-index: 1;
}
.r-press__spin {
  animation: r-press-spin 0.9s linear infinite;
}

/* Breaking-news ticker. */
.r-press__ticker {
  display: flex;
  align-items: stretch;
  margin-top: 14px;
  overflow: hidden;
  border: 2px solid var(--r-color-panel-border);
  border-radius: 4px;
  background: var(--r-color-panel);
}
.r-press__ticker-label {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  padding: 0 12px;
  font-family: var(--r-press-pixel);
  font-size: 0.6rem;
  text-transform: uppercase;
  color: var(--r-color-brand-on-primary);
  background: var(--r-color-brand-primary);
}
.r-press__ticker-window {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  mask-image: linear-gradient(
    90deg,
    transparent,
    var(--r-color-fg) 4%,
    var(--r-color-fg) 96%,
    transparent
  );
}
.r-press__ticker-track {
  display: flex;
  gap: 40px;
  width: max-content;
  margin: 0;
  padding: 10px 0 10px 100%;
  list-style: none;
  animation: r-press-ticker 70s linear infinite;
}
.r-press__ticker:hover .r-press__ticker-track,
.r-press__ticker:focus-within .r-press__ticker-track {
  animation-play-state: paused;
}
.r-press__ticker-track a {
  white-space: nowrap;
  font-weight: 600;
}
.r-press__ticker-track a:hover {
  color: var(--r-color-brand-primary);
}

/* Cover story: the big picture, a shouty headline and cover lines. */
.r-press__cover-story {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
  gap: 16px;
  margin-top: 18px;
}
.r-press__cover-story--wide {
  grid-template-columns: 1fr;
}
.r-press__cover-story-link {
  position: relative;
  display: flex;
  align-items: flex-end;
  min-height: 380px;
  overflow: hidden;
  border: 4px solid var(--r-press-tone);
  border-radius: 6px;
  background: var(--r-color-surface);
  box-shadow: 8px 8px 0 color-mix(in srgb, var(--r-press-tone) 55%, transparent);
  isolation: isolate;
}
.r-press__cover-story-link img {
  position: absolute;
  inset: 0;
  z-index: -2;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 400ms ease;
}
.r-press__cover-story-link:hover img {
  transform: scale(1.04);
}
.r-press__cover-story-shade {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    repeating-linear-gradient(
      to bottom,
      color-mix(in srgb, var(--r-color-overlay-scrim-soft) 25%, transparent) 0
        1px,
      transparent 1px 3px
    ),
    linear-gradient(
      180deg,
      transparent 25%,
      var(--r-color-overlay-scrim-strong)
    );
}
.r-press__cover-story-copy {
  display: grid;
  gap: 10px;
  padding: 22px;
  color: var(--r-color-overlay-fg);
}
.r-press__cover-story-label {
  justify-self: start;
  padding: 6px 10px;
  font-family: var(--r-press-pixel);
  font-size: 0.6rem;
  text-transform: uppercase;
  color: var(--r-color-brand-on-primary);
  background: var(--r-press-tone);
}
.r-press__cover-story-title {
  font-size: clamp(1.4rem, 3vw, 2.4rem);
  font-weight: 900;
  line-height: 1.1;
  text-transform: uppercase;
  text-shadow:
    3px 3px 0 var(--r-color-overlay-scrim-strong),
    0 0 16px color-mix(in srgb, var(--r-press-tone) 70%, transparent);
  overflow-wrap: anywhere;
}
.r-press__cover-story-summary {
  max-width: 70ch;
  font-size: 0.95rem;
  color: var(--r-color-overlay-fg-secondary);
}
.r-press__cover-lines {
  display: grid;
  grid-auto-rows: minmax(min-content, 1fr);
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-press__cover-lines li {
  display: flex;
  min-width: 0;
}
.r-press__cover-lines a {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  min-width: 0;
  padding: 12px;
  border-left: 6px solid var(--r-press-tone);
  border-radius: 4px;
  background: var(--r-color-panel);
  transition: transform 120ms ease;
}
.r-press__cover-lines a:hover {
  transform: translateX(4px);
}
.r-press__cover-line-badge {
  font-size: 1.6rem;
  line-height: 1;
}
.r-press__cover-line-source {
  display: block;
  margin-bottom: 4px;
  font-family: var(--r-press-pixel);
  font-size: 0.5rem;
  text-transform: uppercase;
  color: var(--r-press-tone);
}
.r-press__cover-line-title {
  font-weight: 800;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

/* Starburst stickers ("HOT!", "NEW!"). */
.r-press__burst {
  position: absolute;
  z-index: 2;
  display: grid;
  place-items: center;
  font-family: var(--r-press-pixel);
  color: var(--r-color-fg-heading);
  clip-path: polygon(
    50% 0%,
    61% 18%,
    82% 9%,
    79% 31%,
    100% 35%,
    84% 50%,
    100% 65%,
    79% 69%,
    82% 91%,
    61% 82%,
    50% 100%,
    39% 82%,
    18% 91%,
    21% 69%,
    0% 65%,
    16% 50%,
    0% 35%,
    21% 31%,
    18% 9%,
    39% 18%
  );
}
.r-press__burst--hot {
  top: 14px;
  right: 14px;
  width: 96px;
  height: 96px;
  font-size: 0.85rem;
  color: var(--r-color-canvas-bg-deep);
  background: var(--r-color-overlay-gold);
  transform: rotate(12deg);
  animation: r-press-pulse 1.8s ease-in-out infinite;
}
.r-press__burst--new {
  top: -4px;
  left: -4px;
  width: 46px;
  height: 46px;
  font-size: 0.45rem;
  color: var(--r-color-overlay-fg);
  background: var(--r-color-romm-red);
  transform: rotate(-14deg);
}

/* RANews: a magazine cover beside the issue details. */
.r-press__edition {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr);
  align-items: center;
  gap: 24px;
  margin: 18px 0;
  padding: 20px;
  border: 2px solid var(--r-color-panel-border);
  border-radius: 6px;
  background:
    linear-gradient(
      135deg,
      color-mix(
        in srgb,
        var(--r-color-provider-retroachievements) 14%,
        transparent
      ),
      transparent 55%
    ),
    var(--r-color-panel);
}
.r-press__cover {
  position: relative;
  display: grid;
  align-content: space-between;
  aspect-ratio: 3 / 4;
  padding: 14px;
  overflow: hidden;
  border: 3px solid var(--r-color-fg-heading);
  border-radius: 4px;
  color: var(--r-color-fg-heading);
  background: linear-gradient(
    160deg,
    var(--r-color-brand-primary),
    var(--r-color-brand-accent) 60%,
    var(--r-color-provider-retroachievements)
  );
  box-shadow: 8px 8px 0 color-mix(in srgb, var(--r-color-fg) 22%, transparent);
  transform: rotate(-2deg);
  transition: transform 160ms ease;
}
.r-press__cover:hover,
.r-press__cover:focus-visible {
  transform: rotate(0) scale(1.03);
}
.r-press__cover img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.45;
}
.r-press__cover-logo {
  position: relative;
  font-family: var(--r-press-pixel);
  font-size: 1.7rem;
  line-height: 1.15;
  color: var(--r-color-brand-on-primary);
  text-shadow: 3px 3px 0 var(--r-color-overlay-scrim-soft);
}
.r-press__cover-emoji {
  position: relative;
  font-size: 1.9rem;
  letter-spacing: 4px;
}
.r-press__cover-issue {
  position: relative;
  padding: 6px 8px;
  font-family: var(--r-press-pixel);
  font-size: 0.6rem;
  line-height: 1.5;
  text-transform: uppercase;
  color: var(--r-color-brand-on-primary);
  background: var(--r-color-overlay-scrim-soft);
}
.r-press__edition-copy {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.r-press__edition h2 {
  font-family: var(--r-press-pixel);
  font-weight: 400;
  font-size: 1.3rem;
  color: var(--r-color-fg-heading);
}
.r-press__issue {
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--r-color-brand-primary) !important;
}
.r-press__issue:hover {
  text-decoration: underline;
}
.r-press__issue-summary {
  max-width: 62ch;
}
.r-press__edition-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 6px;
}
.r-press__cta,
.r-press__magazine-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 16px;
  border: 2px solid var(--r-color-brand-primary);
  border-radius: 4px;
  font-weight: 600;
  transition:
    transform 120ms ease,
    box-shadow 120ms ease;
}
.r-press__cta {
  color: var(--r-color-brand-on-primary) !important;
  background: var(--r-color-brand-primary);
  box-shadow: 4px 4px 0 color-mix(in srgb, var(--r-color-fg) 25%, transparent);
}
.r-press__cta:hover,
.r-press__magazine-link:hover {
  transform: translate(-2px, -2px);
  box-shadow: 6px 6px 0 color-mix(in srgb, var(--r-color-fg) 25%, transparent);
}

/* "Did you know?" facts. */
.r-press__facts {
  margin: 18px 0;
  padding: 20px;
  border: 2px solid var(--r-color-panel-border);
  border-radius: 6px;
  background: color-mix(in srgb, var(--r-color-brand-primary) 7%, transparent);
}
.r-press__facts-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
  margin-bottom: 14px;
}
.r-press__facts-head h2 {
  margin: 0;
  font-family: var(--r-press-pixel);
  font-size: 1rem;
  line-height: 1.5;
}
.r-press__facts-head p {
  margin: 0;
  color: var(--r-color-fg-secondary);
  font-size: 0.875rem;
}
.r-press__facts-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-press__fact {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border: 2px solid var(--r-color-panel-border);
  border-radius: 4px;
  background: var(--r-color-surface);
  box-shadow: 4px 4px 0 color-mix(in srgb, var(--r-color-fg) 18%, transparent);
}
.r-press__fact-emoji {
  font-size: 1.75rem;
  line-height: 1;
}
.r-press__fact-tag {
  margin: 0;
  color: var(--r-color-brand-primary);
  font-size: 0.8125rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.r-press__fact-text {
  flex: 1;
  margin: 0;
  line-height: 1.55;
}
.r-press__fact-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.r-press__fact-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 6px 12px;
  border: 2px solid var(--r-color-brand-primary);
  border-radius: 4px;
  font-weight: 600;
  transition: transform 120ms ease;
}
.r-press__fact-link:hover,
.r-press__fact-link:focus-visible {
  transform: translate(-2px, -2px);
}

/* Publisher cabinets. */
.r-press__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}
/* An odd one out spans the row, so the cabinets always form a rectangle. */
.r-press__source:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}
.r-press__source {
  --r-press-tone: var(--r-color-brand-primary);
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* Equal cabinets; each scrolls its own headlines. */
  height: clamp(560px, 78vh, 880px);
  padding: 14px;
  border: 2px solid
    color-mix(in srgb, var(--r-press-tone) 55%, var(--r-color-panel-border));
  border-radius: 6px;
  background:
    linear-gradient(
      180deg,
      color-mix(in srgb, var(--r-press-tone) 12%, transparent),
      transparent 140px
    ),
    var(--r-color-panel);
  box-shadow: 0 0 18px color-mix(in srgb, var(--r-press-tone) 18%, transparent);
}
.r-press__source-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 3px dashed
    color-mix(in srgb, var(--r-press-tone) 70%, transparent);
}
.r-press__badge {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  font-size: 1.5rem;
  border: 2px solid var(--r-press-tone);
  border-radius: 4px;
  background: color-mix(
    in srgb,
    var(--r-press-tone) 18%,
    var(--r-color-surface)
  );
  box-shadow: 3px 3px 0 color-mix(in srgb, var(--r-press-tone) 45%, transparent);
}
.r-press__source-title {
  display: grid;
  flex: 1;
  gap: 4px;
  min-width: 0;
}
.r-press__source-head h2 {
  font-family: var(--r-press-pixel);
  font-weight: 400;
  font-size: 0.85rem;
  line-height: 1.4;
  color: var(--r-color-fg-heading);
}
.r-press__source-head h2 a:hover {
  color: var(--r-press-tone);
}
.r-press__source-head p {
  font-size: 0.75rem;
}
.r-press__led {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  font-family: var(--r-press-pixel);
  font-size: 0.5rem;
  text-transform: uppercase;
  color: var(--r-color-success);
}
.r-press__led::before {
  content: "";
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--r-color-success);
  box-shadow: 0 0 8px var(--r-color-success);
  animation: r-press-blink 1.6s steps(1) infinite;
}

.r-press__headlines {
  display: grid;
  align-content: start;
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0 4px 0 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--r-press-tone) 60%, transparent)
    transparent;
}
.r-press__story + .r-press__story {
  border-top: 1px solid var(--r-color-panel-border);
}
.r-press__story a {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  min-height: 44px;
  padding: 10px 4px;
  border-radius: 4px;
  transition: background 120ms ease;
}
.r-press__story a:hover,
.r-press__story a:focus-visible {
  background: var(--r-color-surface-hover);
}
.r-press__story a:hover .r-press__story-title {
  color: var(--r-press-tone);
}
.r-press__thumb {
  position: relative;
  display: block;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border: 2px solid
    color-mix(in srgb, var(--r-press-tone) 40%, var(--r-color-panel-border));
  border-radius: 3px;
  background: var(--r-color-surface);
}
.r-press__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 200ms ease;
}
.r-press__story a:hover .r-press__thumb img {
  transform: scale(1.06);
}
.r-press__tile {
  display: grid;
  place-items: center;
  height: 100%;
  font-size: 1.6rem;
  background:
    conic-gradient(
        color-mix(in srgb, var(--r-press-tone) 22%, transparent) 25%,
        transparent 0 50%,
        color-mix(in srgb, var(--r-press-tone) 22%, transparent) 0 75%,
        transparent 0
      )
      0 0 / 12px 12px,
    var(--r-color-surface);
}
.r-press__story-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.r-press__story-title {
  font-weight: 600;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.r-press__story time {
  font-size: 0.75rem;
}

/* The lead story runs full width with its picture on top. */
.r-press__story--lead a {
  grid-template-columns: 1fr;
  padding-top: 12px;
}
.r-press__story--lead .r-press__thumb {
  border-width: 3px;
}
.r-press__story--lead .r-press__tile {
  font-size: 3rem;
}
.r-press__story--lead .r-press__story-title {
  font-size: 1.15rem;
  font-weight: 800;
}
.r-press__story-summary {
  display: -webkit-box;
  overflow: hidden;
  font-size: 0.9rem;
  color: var(--r-color-fg-secondary);
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
}

.r-press__notice {
  margin: 12px 0 !important;
}
.r-press__loading {
  display: flex;
  justify-content: center;
  padding: 24px;
}

@keyframes r-press-pulse {
  50% {
    transform: rotate(12deg) scale(1.08);
  }
}
@keyframes r-press-blink {
  50% {
    opacity: 0;
  }
}
@keyframes r-press-spin {
  to {
    transform: rotate(360deg);
  }
}
@keyframes r-press-ticker {
  to {
    transform: translateX(-100%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .r-press__blink,
  .r-press__burst--hot,
  .r-press__led::before,
  .r-press__spin {
    animation: none;
  }
  .r-press__ticker-track {
    animation: none;
    padding-left: 12px;
  }
  .r-press__ticker-window {
    overflow-x: auto;
  }
  .r-press__cover {
    transform: none;
  }
}

html[data-bp~="sm-and-down"] .r-press__cover-story {
  grid-template-columns: 1fr;
}
html[data-bp~="sm-and-down"] .r-press__cover-lines {
  grid-auto-rows: auto;
}
/* One column on phones: the page scrolls, not each cabinet. */
html[data-bp~="sm-and-down"] .r-press__grid {
  grid-template-columns: 1fr;
}
html[data-bp~="sm-and-down"] .r-press__facts-list {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
html[data-bp~="xs"] .r-press__facts-list {
  grid-template-columns: 1fr;
}
html[data-bp~="xs"] .r-press__facts {
  padding: 14px 12px;
}
html[data-bp~="sm-and-down"] .r-press__source {
  height: auto;
}
html[data-bp~="sm-and-down"] .r-press__headlines {
  overflow-y: visible;
}
html[data-bp~="sm-and-down"] .r-press__cover-story-link {
  min-height: 300px;
}
html[data-bp~="sm-and-down"] .r-press__edition {
  grid-template-columns: 150px minmax(0, 1fr);
  gap: 18px;
}
html[data-bp~="sm-and-down"] .r-press__cover-logo {
  font-size: 1.25rem;
}
html[data-bp~="xs"] .r-press {
  padding: 12px;
}
html[data-bp~="xs"] .r-press__masthead {
  padding: 20px 14px 16px;
}
html[data-bp~="xs"] .r-press__cover-story-link {
  min-height: 260px;
}
html[data-bp~="xs"] .r-press__cover-story-copy {
  padding: 14px;
}
html[data-bp~="xs"] .r-press__burst--hot {
  width: 72px;
  height: 72px;
  font-size: 0.6rem;
}
html[data-bp~="xs"] .r-press__refresh {
  width: 100%;
}
html[data-bp~="xs"] .r-press__edition {
  grid-template-columns: 1fr;
  justify-items: center;
  padding: 16px 12px;
}
html[data-bp~="xs"] .r-press__cover {
  width: min(60vw, 200px);
}
html[data-bp~="xs"] .r-press__edition-copy {
  justify-items: center;
  text-align: center;
}
html[data-bp~="xs"] .r-press__edition-actions {
  justify-content: center;
  width: 100%;
}
html[data-bp~="xs"] .r-press__cta,
html[data-bp~="xs"] .r-press__magazine-link {
  flex: 1 1 100%;
  justify-content: center;
}
html[data-bp~="xs"] .r-press__story a {
  grid-template-columns: 92px minmax(0, 1fr);
}
html[data-bp~="xs"] .r-press__story--lead a {
  grid-template-columns: 1fr;
}
</style>
