<script setup lang="ts">
// Gamer profile (rommking): your own gaming at a glance. A banner with your
// picture, level and favourite game, then tiles (hours, games, beaten, 100%,
// achievements, mastered) and cards for your favourite game and console,
// top genres, recently played, rarest achievements and your lists.
// Everything comes from GET /api/profile (your data only). One column on
// phones, two on tablets, three on desktop.
import { storeToRefs } from "pinia";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { GamerProfileSchema } from "@/__generated__";
import {
  XP_PER_ACHIEVEMENT,
  XP_PER_LEVEL,
} from "@/components/Home/Widgets/ascension";
import { useFetchState } from "@/composables/useFetchState";
import { usePageTitle } from "@/composables/usePageTitle";
import { REmptyState, RIcon, RSpinner } from "@/lib";
import { ROUTES } from "@/plugins/router";
import api from "@/services/api";
import storeAuth from "@/stores/auth";
import { formatPlayTime } from "@/utils/time";
import { userAvatarUrl } from "@/utils/userAvatar";

const { t, locale } = useI18n();
usePageTitle(() => t("profile.title"));

const { user } = storeToRefs(storeAuth());

const {
  state: profile,
  isLoading: loading,
  error,
} = useFetchState<GamerProfileSchema | null>(
  () => api.get<GamerProfileSchema>("/profile").then(({ data }) => data),
  null,
);

const avatar = computed(() =>
  userAvatarUrl({
    userId: profile.value?.user_id,
    avatarPath: profile.value?.avatar_path,
    updatedAt: user.value?.updated_at,
  }),
);

const bcp47 = () => locale.value.replace("_", "-");
const time = (ms: number) => formatPlayTime(ms) ?? t("profile.no-time");
const num = (n: number) => n.toLocaleString(bcp47());
const day = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString(bcp47(), {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "";

const level = computed(() => {
  const unlocks = profile.value?.achievements?.unlocks ?? 0;
  const xp = unlocks * XP_PER_ACHIEVEMENT;
  return {
    level: 1 + Math.floor(xp / XP_PER_LEVEL),
    percent: ((xp % XP_PER_LEVEL) / XP_PER_LEVEL) * 100,
  };
});

const tiles = computed(() => {
  const p = profile.value;
  if (!p) return [];
  const out = [
    { icon: "mdi-timer-outline", value: time(p.play.total_ms), label: t("profile.time") },
    { icon: "mdi-gamepad-variant-outline", value: num(p.play.games), label: t("profile.games") },
    { icon: "mdi-flag-checkered", value: num(p.library.beaten), label: t("profile.beaten") },
    { icon: "mdi-check-decagram-outline", value: num(p.library.completed_100), label: t("profile.completed") },
  ];
  if (p.achievements) {
    out.push(
      { icon: "mdi-trophy-outline", value: num(p.achievements.unlocks), label: t("profile.achievements") },
      { icon: "mdi-crown-outline", value: num(p.achievements.mastered), label: t("profile.mastered") },
    );
  }
  return out;
});

const lists = computed(() => {
  const l = profile.value?.library;
  if (!l) return [];
  return [
    { icon: "mdi-play-circle-outline", value: l.playing, label: t("profile.playing") },
    { icon: "mdi-clock-outline", value: l.backlog, label: t("profile.backlog") },
    { icon: "mdi-star-outline", value: l.wishlist, label: t("profile.wishlist") },
    { icon: "mdi-disc", value: l.owned_physical, label: t("profile.owned") },
  ];
});

const genreMax = computed(() => profile.value?.play.top_genres[0]?.ms ?? 0);
const pct = (ms: number, max: number) =>
  `${max > 0 ? Math.max(4, (ms / max) * 100) : 0}%`;
const banner = computed(() => profile.value?.play.favourite_game?.rom.cover ?? null);
const empty = computed(
  () =>
    !!profile.value &&
    profile.value.play.total_ms === 0 &&
    !profile.value.achievements?.unlocks &&
    !profile.value.library.beaten,
);

defineExpose({ tiles, level });
</script>

<template>
  <div class="r-gp">
    <div v-if="loading && !profile" class="r-gp__loading"><RSpinner /></div>
    <p v-else-if="error" class="r-gp__error">{{ t("profile.load-error") }}</p>

    <template v-else-if="profile">
      <header class="r-gp__hero">
        <div
          v-if="banner"
          class="r-gp__banner"
          :style="{ backgroundImage: `url(${banner})` }"
          aria-hidden="true"
        />
        <div class="r-gp__who">
          <img :src="avatar" alt="" class="r-gp__avatar" />
          <div class="r-gp__names">
            <h1>{{ profile.username }}</h1>
            <p v-if="profile.member_since" class="r-gp__since">
              {{ t("profile.member-since", { date: day(profile.member_since) }) }}
            </p>
            <a
              v-if="profile.achievements?.ra"
              :href="profile.achievements.ra.profile_url"
              target="_blank"
              rel="noopener"
              class="r-gp__ra"
            >
              <RIcon icon="mdi-trophy-variant-outline" size="14" />
              {{ profile.achievements.ra.user }} ·
              {{ t("profile.points", { n: num(profile.achievements.ra.points_softcore + profile.achievements.ra.points_hardcore) }) }}
            </a>
          </div>
          <div v-if="profile.achievements" class="r-gp__level">
            <span class="r-gp__level-num">{{ level.level }}</span>
            <span class="r-gp__level-lbl">{{ t("profile.level") }}</span>
            <span class="r-gp__level-bar"><span :style="{ width: `${level.percent}%` }" /></span>
          </div>
        </div>
      </header>

      <REmptyState
        v-if="empty"
        icon="mdi-account-star-outline"
        :title="t('profile.empty-title')"
        :hint="t('profile.empty-body')"
      />

      <section class="r-gp__tiles">
        <div v-for="tile in tiles" :key="tile.label" class="r-gp__tile">
          <RIcon :icon="tile.icon" size="18" class="r-gp__tile-icon" />
          <span class="r-gp__tile-num">{{ tile.value }}</span>
          <span class="r-gp__tile-lbl">{{ tile.label }}</span>
        </div>
      </section>

      <div class="r-gp__grid">
        <section v-if="profile.play.favourite_game" class="r-gp__card">
          <h2><RIcon icon="mdi-heart-outline" size="16" />{{ t("profile.favourite-game") }}</h2>
          <RouterLink
            :to="{ name: ROUTES.ROM, params: { rom: profile.play.favourite_game.rom.id } }"
            class="r-gp__game"
          >
            <img
              v-if="profile.play.favourite_game.rom.cover"
              :src="profile.play.favourite_game.rom.cover"
              alt=""
              class="r-gp__cover r-gp__cover--big"
            />
            <span class="r-gp__gtext">
              <span class="r-gp__gname">{{ profile.play.favourite_game.rom.name }}</span>
              <span class="r-gp__gmeta">{{ profile.play.favourite_game.rom.platform }}</span>
              <span class="r-gp__gtime">{{ time(profile.play.favourite_game.ms) }}</span>
            </span>
          </RouterLink>
        </section>

        <section v-if="profile.play.favourite_platform || profile.play.top_genres.length" class="r-gp__card">
          <h2><RIcon icon="mdi-controller" size="16" />{{ t("profile.favourite-console") }}</h2>
          <p v-if="profile.play.favourite_platform" class="r-gp__console">
            <span>{{ profile.play.favourite_platform.name }}</span>
            <span class="r-gp__gtime">{{ time(profile.play.favourite_platform.ms) }}</span>
          </p>
          <template v-if="profile.play.top_genres.length">
            <h3>{{ t("profile.top-genres") }}</h3>
            <ul class="r-gp__rows">
              <li v-for="g in profile.play.top_genres" :key="g.name">
                <span class="r-gp__rname">{{ g.name }}</span>
                <span class="r-gp__bar"><span :style="{ width: pct(g.ms, genreMax) }" /></span>
              </li>
            </ul>
          </template>
        </section>

        <section class="r-gp__card">
          <h2><RIcon icon="mdi-format-list-checks" size="16" />{{ t("profile.lists") }}</h2>
          <ul class="r-gp__lists">
            <li v-for="l in lists" :key="l.label">
              <RIcon :icon="l.icon" size="16" />
              <span class="r-gp__rname">{{ l.label }}</span>
              <strong>{{ num(l.value) }}</strong>
            </li>
          </ul>
          <RouterLink :to="{ name: ROUTES.WRAPPED }" class="r-gp__more">
            <RIcon icon="mdi-chart-box-outline" size="16" />{{ t("profile.open-stats") }}
          </RouterLink>
        </section>

        <section v-if="profile.play.recent.length" class="r-gp__card r-gp__card--wide">
          <h2><RIcon icon="mdi-history" size="16" />{{ t("profile.recent") }}</h2>
          <div class="r-gp__recent">
            <RouterLink
              v-for="g in profile.play.recent"
              :key="g.rom.id"
              :to="{ name: ROUTES.ROM, params: { rom: g.rom.id } }"
              class="r-gp__tilegame"
              :title="`${g.rom.name} · ${day(g.last_played)}`"
            >
              <img v-if="g.rom.cover" :src="g.rom.cover" alt="" class="r-gp__cover" loading="lazy" />
              <span v-else class="r-gp__cover r-gp__cover--none" />
              <span class="r-gp__tname">{{ g.rom.name }}</span>
              <span class="r-gp__gmeta">{{ day(g.last_played) }}</span>
            </RouterLink>
          </div>
        </section>

        <section v-if="profile.achievements?.rarest.length" class="r-gp__card r-gp__card--wide">
          <h2><RIcon icon="mdi-diamond-stone" size="16" />{{ t("profile.rarest") }}</h2>
          <ul class="r-gp__rare">
            <li v-for="a in profile.achievements.rarest" :key="`${a.rom.id}-${a.title}`">
              <img v-if="a.badge_url" :src="a.badge_url" alt="" class="r-gp__badge" loading="lazy" />
              <span class="r-gp__gtext">
                <span class="r-gp__gname">{{ a.title }}</span>
                <RouterLink :to="{ name: ROUTES.ROM, params: { rom: a.rom.id } }" class="r-gp__gmeta r-gp__link">
                  {{ a.rom.name }}
                </RouterLink>
              </span>
              <span class="r-gp__pct">{{ t("profile.of-players", { n: a.percent }) }}</span>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.r-gp {
  padding: 24px var(--r-row-pad, 24px) 40px;
  max-width: 1200px;
  margin: 0 auto;
}
.r-gp__loading {
  display: grid;
  place-items: center;
  padding: 60px 0;
}
.r-gp__error {
  color: var(--r-color-danger);
}
.r-gp__hero {
  position: relative;
  overflow: hidden;
  border-radius: 18px;
  padding: 28px;
  margin-bottom: 16px;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--r-color-brand-primary) 45%, transparent),
    color-mix(in srgb, var(--r-color-brand-primary) 10%, transparent)
  );
}
.r-gp__banner {
  position: absolute;
  inset: -20px;
  background-size: cover;
  background-position: center;
  filter: blur(22px) saturate(1.2);
  opacity: 0.35;
}
.r-gp__who {
  position: relative;
  display: flex;
  align-items: center;
  gap: 20px;
}
.r-gp__avatar {
  width: 96px;
  height: 96px;
  border-radius: 50%;
  object-fit: cover;
  flex: none;
  border: 3px solid var(--r-color-brand-primary);
}
.r-gp__names {
  flex: 1;
  min-width: 0;
}
.r-gp__names h1 {
  margin: 0;
  font-size: 30px;
  overflow-wrap: anywhere;
}
.r-gp__since {
  margin: 4px 0 0;
  color: var(--r-color-fg-secondary);
}
.r-gp__ra {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  color: var(--r-color-fg);
  text-decoration: none;
  font-size: 13px;
}
.r-gp__ra:hover {
  color: var(--r-color-brand-primary);
}
.r-gp__level {
  display: grid;
  justify-items: center;
  gap: 4px;
  min-width: 96px;
  flex: none;
}
.r-gp__level-num {
  font-size: 40px;
  font-weight: 800;
  line-height: 1;
}
.r-gp__level-lbl,
.r-gp__tile-lbl,
.r-gp__card h3 {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--r-color-fg-secondary);
}
.r-gp__level-bar,
.r-gp__bar {
  display: block;
  width: 100%;
  height: 6px;
  border-radius: 99px;
  background: color-mix(in srgb, var(--r-color-fg) 12%, transparent);
  overflow: hidden;
}
.r-gp__level-bar > span,
.r-gp__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--r-color-brand-primary);
}
.r-gp__tiles {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
  margin: 16px 0;
}
.r-gp__tile,
.r-gp__card {
  padding: 16px;
  border-radius: 14px;
  background: var(--r-color-surface);
  min-width: 0;
}
.r-gp__tile {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.r-gp__tile-icon {
  color: var(--r-color-brand-primary);
}
.r-gp__tile-num {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.15;
  overflow-wrap: anywhere;
}
.r-gp__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.r-gp__card--wide {
  grid-column: span 3;
}
.r-gp__card h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  font-size: 13px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--r-color-fg-secondary);
}
.r-gp__card h3 {
  margin: 14px 0 8px;
}
.r-gp__game {
  display: flex;
  gap: 14px;
  align-items: center;
  color: inherit;
  text-decoration: none;
}
.r-gp__cover {
  width: 64px;
  aspect-ratio: 3 / 4;
  object-fit: cover;
  border-radius: 8px;
  flex: none;
}
.r-gp__cover--big {
  width: 96px;
}
.r-gp__cover--none {
  background: color-mix(in srgb, var(--r-color-fg) 8%, transparent);
}
.r-gp__gtext {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}
.r-gp__gname {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.r-gp__gmeta {
  font-size: 12px;
  color: var(--r-color-fg-secondary);
}
.r-gp__gtime {
  font-weight: 700;
  color: var(--r-color-brand-primary);
  font-variant-numeric: tabular-nums;
}
.r-gp__console {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}
.r-gp__rows,
.r-gp__lists,
.r-gp__rare {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.r-gp__rows li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}
.r-gp__rname {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}
.r-gp__lists li {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 28px;
}
.r-gp__more {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  color: var(--r-color-brand-primary);
  text-decoration: none;
  font-weight: 600;
}
.r-gp__recent {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
}
.r-gp__tilegame {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: inherit;
  text-decoration: none;
  min-width: 0;
}
.r-gp__tilegame .r-gp__cover {
  width: 100%;
}
.r-gp__tname {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.r-gp__rare li {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
}
.r-gp__badge {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  flex: none;
}
.r-gp__link {
  text-decoration: none;
}
.r-gp__link:hover {
  color: var(--r-color-brand-primary);
}
.r-gp__pct {
  flex: none;
  font-weight: 700;
  color: var(--r-color-brand-primary);
  font-variant-numeric: tabular-nums;
}

html[data-bp~="md-and-down"] .r-gp__tiles {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
html[data-bp~="md-and-down"] .r-gp__grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
html[data-bp~="md-and-down"] .r-gp__card--wide {
  grid-column: span 2;
}
html[data-bp~="md-and-down"] .r-gp__recent {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

html[data-bp~="sm-and-down"] .r-gp {
  padding: 16px 16px 96px;
}
html[data-bp~="xs"] .r-gp__hero {
  padding: 20px 16px;
}
html[data-bp~="xs"] .r-gp__who {
  flex-wrap: wrap;
  gap: 14px;
}
html[data-bp~="xs"] .r-gp__avatar {
  width: 72px;
  height: 72px;
}
html[data-bp~="xs"] .r-gp__names h1 {
  font-size: 24px;
}
html[data-bp~="xs"] .r-gp__level {
  min-width: 0;
  width: 100%;
  grid-template-columns: auto auto minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}
html[data-bp~="xs"] .r-gp__level-num {
  font-size: 28px;
}
html[data-bp~="xs"] .r-gp__tiles {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
html[data-bp~="xs"] .r-gp__grid {
  grid-template-columns: minmax(0, 1fr);
}
html[data-bp~="xs"] .r-gp__card--wide {
  grid-column: auto;
}
html[data-bp~="xs"] .r-gp__recent {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
</style>
