<script setup lang="ts">
// ReleaseNotes (rommking): the "What's new" popup, like Sonarr's after an
// update.
//  * Opening RomKing after an update shows the notes of every release the
//    user hasn't acknowledged yet (just the latest for someone new).
//    Acknowledge stores the latest id per user and closes.
//  * A tab left open while a new build is deployed notices it (every few
//    minutes and whenever the tab comes back into view) and shows the new
//    notes; Acknowledge then reloads so the tab runs the new build.
//  * "What's new" in the user menu reopens the full history any time.
// It never opens over a game being played, nor before a new user's Guide.
import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { useEmitterEvent } from "@/composables/useEmitterEvent";
import { useGuideGate } from "@/composables/useGuideGate";
import { useStartupDialogs } from "@/composables/useStartupDialogs";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { RButton, RDialog } from "@/lib";
import { ROUTES } from "@/plugins/routeNames";
import storeAuth from "@/stores/auth";
import storePlaying from "@/stores/playing";
import {
  fetchReleases,
  type RomkingRelease,
  serverHasNewBuild,
  unseenReleases,
} from "@/utils/rommkingReleases";

const CHECK_EVERY_MS = 5 * 60 * 1000;

const { t } = useI18n();
const router = useRouter();
const { user } = storeToRefs(storeAuth());
const { playing, stageActive } = storeToRefs(storePlaying());
const { mustReadGuide } = useGuideGate();
const { raWelcomeOpen, releaseNotesOpen } = useStartupDialogs();
const lastSeen = useUserLocalStorage<string>("romking:release-seen", "");

const open = ref(false);
// "unseen" after an update, "update" when a newer build is live than this
// tab runs (Acknowledge reloads), "history" from the user menu.
const mode = ref<"unseen" | "update" | "history">("unseen");
const shown = ref<RomkingRelease[]>([]);
const latestId = ref("");
const pending = ref(false);

// Automated browsers (end-to-end tests) never get the popup in their way.
const automated = typeof navigator !== "undefined" && navigator.webdriver;
// A game, the Guide or the RetroAchievements welcome comes first.
const busy = computed(
  () =>
    playing.value ||
    stageActive.value ||
    mustReadGuide.value ||
    raWelcomeOpen.value,
);

function show(next: typeof mode.value, releases: RomkingRelease[]) {
  mode.value = next;
  shown.value = releases;
  pending.value = true;
  if (!busy.value) open.value = true;
}

// A popup that came due while busy waits until that's over.
watch(busy, (isBusy) => {
  if (!isBusy && pending.value && !open.value) open.value = true;
});
// Closing with X (or Escape in history) is "not now": nothing is stored, so
// unacknowledged notes come back the next time RomKing opens.
watch(open, (isOpen) => {
  releaseNotesOpen.value = isOpen;
  if (!isOpen && !busy.value) pending.value = false;
});

async function checkUnseen() {
  if (automated || !user.value || pending.value) return;
  try {
    const releases = await fetchReleases();
    latestId.value = releases[0]?.id ?? "";
    const unseen = unseenReleases(releases, lastSeen.value);
    if (unseen.length) show("unseen", unseen);
  } catch (error) {
    console.error("Release notes unavailable", error);
  }
}

async function checkForNewBuild() {
  if (automated || !user.value || mode.value === "update") return;
  try {
    if (!(await serverHasNewBuild())) return;
    const releases = await fetchReleases().catch(() => []);
    latestId.value = releases[0]?.id ?? latestId.value;
    show("update", unseenReleases(releases, lastSeen.value));
  } catch {
    // Offline or mid-deploy: the next check tries again.
  }
}

watch(
  user,
  (u) => {
    if (u) window.setTimeout(() => void checkUnseen(), 1500);
  },
  { immediate: true },
);
useIntervalFn(() => void checkForNewBuild(), CHECK_EVERY_MS);
const visibility = useDocumentVisibility();
watch(visibility, (v) => {
  if (v === "visible") void checkForNewBuild();
});

async function openHistory() {
  try {
    const releases = await fetchReleases();
    latestId.value = releases[0]?.id ?? "";
    show("history", releases);
    open.value = true;
  } catch (error) {
    console.error("Release notes unavailable", error);
  }
}
useEmitterEvent("showRomkingReleases", () => void openHistory());

function acknowledge() {
  if (latestId.value) lastSeen.value = latestId.value;
  open.value = false;
  pending.value = false;
  if (mode.value === "update") window.location.reload();
}

// The full list, like Sonarr's Updates page. Opening it acknowledges.
function seeAll() {
  acknowledge();
  void router.push({ name: ROUTES.WHATS_NEW });
}

// A release's link opens the page or Guide section it is about.
function openLink(to: string) {
  acknowledge();
  void router.push(to);
}

const sections = [
  {
    key: "new",
    emoji: "✨",
    label: "common.release-notes-new",
  },
  {
    key: "changed",
    emoji: "🔄",
    label: "common.release-notes-changed",
  },
  {
    key: "fixed",
    emoji: "🔧",
    label: "common.release-notes-fixed",
  },
] as const;

const heading = computed(() =>
  mode.value === "update"
    ? t("common.release-notes-updated")
    : t("common.release-notes"),
);

function formatDate(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? date
    : d.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
}
</script>

<template>
  <RDialog
    v-model="open"
    icon="mdi-party-popper"
    width="560"
    scroll-content
    :persistent="mode !== 'history'"
  >
    <template #header>
      <span>{{ heading }}</span>
    </template>
    <template #content>
      <div class="r-relnotes">
        <p v-if="mode === 'update'" class="r-relnotes__lede">
          {{ t("common.release-notes-reload") }}
        </p>
        <article
          v-for="release in shown"
          :key="release.id"
          class="r-relnotes__release"
        >
          <header class="r-relnotes__head">
            <h3 class="r-relnotes__title">
              <span v-if="release.emoji" aria-hidden="true">{{
                release.emoji
              }}</span>
              {{ release.title }}
            </h3>
            <span class="r-relnotes__date">{{ formatDate(release.date) }}</span>
          </header>
          <template v-for="section in sections" :key="section.key">
            <section
              v-if="release[section.key]?.length"
              class="r-relnotes__section"
            >
              <h4 class="r-relnotes__label">
                <span aria-hidden="true">{{ section.emoji }}</span>
                {{ t(section.label) }}
              </h4>
              <ul class="r-relnotes__list">
                <li v-for="(line, i) in release[section.key]" :key="i">
                  {{ line }}
                </li>
              </ul>
            </section>
          </template>
          <img
            v-if="release.images?.length"
            :src="release.images[0]!.src"
            :alt="release.images[0]!.alt"
            loading="lazy"
            class="r-relnotes__image"
          />
          <div
            v-if="mode !== 'update' && release.links?.length"
            class="r-relnotes__links"
          >
            <RButton
              v-for="link in release.links"
              :key="link.to"
              variant="outlined"
              size="small"
              append-icon="mdi-arrow-right"
              @click="openLink(link.to)"
            >
              {{ link.label }}
            </RButton>
          </div>
        </article>
      </div>
    </template>
    <template #footer>
      <div class="r-relnotes__actions">
        <RButton
          v-if="mode !== 'update'"
          variant="text"
          prepend-icon="mdi-format-list-bulleted"
          @click="seeAll"
        >
          {{ t("common.release-notes-all") }}
        </RButton>
        <RButton
          color="primary"
          variant="flat"
          :prepend-icon="mode === 'update' ? 'mdi-refresh' : 'mdi-check'"
          @click="acknowledge"
        >
          {{ t("common.release-notes-acknowledge") }}
        </RButton>
      </div>
    </template>
  </RDialog>
</template>

<style scoped>
.r-relnotes {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.r-relnotes__lede {
  margin: 0;
  color: var(--r-color-fg-secondary);
}
.r-relnotes__release + .r-relnotes__release {
  padding-top: 16px;
  border-top: 1px solid var(--r-color-border);
}
.r-relnotes__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
  margin-bottom: 8px;
}
.r-relnotes__title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 600;
}
.r-relnotes__date {
  font-size: 0.85rem;
  color: var(--r-color-fg-secondary);
}
.r-relnotes__section + .r-relnotes__section {
  margin-top: 10px;
}
.r-relnotes__label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 4px;
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--r-color-fg-secondary);
}
.r-relnotes__list {
  margin: 0;
  padding-left: 22px;
  line-height: 1.5;
}
.r-relnotes__list li + li {
  margin-top: 2px;
}
.r-relnotes__image {
  display: block;
  width: 100%;
  max-height: 240px;
  object-fit: cover;
  object-position: top;
  margin-top: 10px;
  border-radius: 10px;
  border: 1px solid var(--r-color-border);
}
.r-relnotes__links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--r-space-2);
  margin-top: 10px;
}
.r-relnotes__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--r-space-2);
  justify-content: flex-end;
  width: 100%;
}
</style>
