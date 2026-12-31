<script setup lang="ts">
// RAWelcome (rommking): a first-time guide to linking RetroAchievements.
// Shown to a signed-in user with no RetroAchievements account linked, once
// per visit until they act: "Set it up now" opens their profile at the
// RetroAchievements section, "Later" waits a week, "Don't show again" stops.
import { storeToRefs } from "pinia";
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useGuideGate } from "@/composables/useGuideGate";
import { useStartupDialogs } from "@/composables/useStartupDialogs";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { RButton, RDialog, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/routeNames";
import storeAuth from "@/stores/auth";
import storePlaying from "@/stores/playing";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const auth = storeAuth();
const { user } = storeToRefs(auth);
const { playing } = storeToRefs(storePlaying());
const router = useRouter();
// The guide comes first for a new user; this welcome waits until it's read.
const { mustReadGuide } = useGuideGate();
// It takes turns with the "What's new" popup instead of stacking on it.
const { raWelcomeOpen, releaseNotesOpen } = useStartupDialogs();
const snoozedUntil = useUserLocalStorage<number>("romking:ra-welcome-until", 0);
const dismissed = useUserLocalStorage<boolean>("romking:ra-welcome-off", false);

const open = ref(false);
// Automated browsers (end-to-end tests) never get the guide in their way.
const automated = typeof navigator !== "undefined" && navigator.webdriver;
const shouldShow = computed(
  () =>
    !automated &&
    !!user.value &&
    !user.value.ra_username &&
    !dismissed.value &&
    Number(snoozedUntil.value || 0) < Date.now() &&
    !playing.value &&
    !mustReadGuide.value &&
    !releaseNotesOpen.value,
);
watch(
  shouldShow,
  (show) => {
    // A moment after the app settles, so it never covers the first paint.
    if (show) window.setTimeout(() => (open.value = shouldShow.value), 1500);
    else open.value = false;
  },
  { immediate: true },
);
watch(open, (isOpen) => (raWelcomeOpen.value = isOpen), { immediate: true });

async function setUp() {
  open.value = false;
  snoozedUntil.value = Date.now() + WEEK_MS;
  if (!user.value) return;
  await router.push({
    name: ROUTES.USER_PROFILE,
    params: { user: user.value.id },
    hash: "#retroachievements",
  });
  window.setTimeout(
    () =>
      document
        .getElementById("retroachievements")
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    400,
  );
}
function later() {
  snoozedUntil.value = Date.now() + WEEK_MS;
  open.value = false;
}
function never() {
  dismissed.value = true;
  open.value = false;
}
</script>

<template>
  <RDialog v-model="open" icon="mdi-trophy" width="520">
    <template #header>
      <span>Unlock achievements as you play</span>
    </template>
    <template #content>
      <div class="r-raw">
        <p class="r-raw__lede">
          Link a free <b>RetroAchievements</b> account and your games come alive
          with goals and trophies, the way Xbox and PlayStation games have them.
        </p>
        <h3 class="r-raw__h">Why set it up?</h3>
        <ul class="r-raw__why">
          <li>
            <RIcon icon="mdi-trophy-outline" size="16" /> Earn achievements in
            thousands of classic games, in streams and the browser player.
          </li>
          <li>
            <RIcon icon="mdi-progress-check" size="16" /> See your progress on
            every game card and page, and get "Beaten" and "Mastered" badges.
          </li>
          <li>
            <RIcon icon="mdi-check-decagram-outline" size="16" /> RomKing marks
            games Finished or 100% for you when you beat or master them.
          </li>
          <li>
            <RIcon icon="mdi-account-group-outline" size="16" /> Compare with
            other players on this server under "Players on this server".
          </li>
        </ul>
        <h3 class="r-raw__h">How (2 minutes)</h3>
        <ol class="r-raw__steps">
          <li>
            Create a free account at
            <a
              href="https://retroachievements.org/createaccount.php"
              target="_blank"
              rel="noopener"
              >retroachievements.org</a
            >
            (skip if you have one).
          </li>
          <li>
            Press <b>Set it up now</b>: your profile opens at the
            RetroAchievements section.
          </li>
          <li>
            Enter your RetroAchievements username and password, then save.
            That's it: start any game and achievements pop up as you play.
          </li>
        </ol>
        <p class="r-raw__note">
          Your password is only used to sign you in to RetroAchievements for
          your games.
        </p>
      </div>
    </template>
    <template #footer>
      <div class="r-raw__actions">
        <RButton variant="text" size="small" @click="never">
          Don't show again
        </RButton>
        <span class="r-raw__spacer" />
        <RButton variant="text" @click="later">Later</RButton>
        <RButton
          color="primary"
          variant="flat"
          prepend-icon="mdi-trophy"
          @click="setUp"
        >
          Set it up now
        </RButton>
      </div>
    </template>
  </RDialog>
</template>

<style scoped>
.r-raw {
  font-size: 14px;
  line-height: 1.5;
}
.r-raw__lede {
  margin: 0 0 10px;
}
.r-raw__h {
  margin: 12px 0 6px;
  font-size: 14px;
}
.r-raw__why {
  margin: 0;
  padding: 0;
  list-style: none;
}
.r-raw__why li {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 4px 0;
  color: var(--r-color-fg-secondary);
}
.r-raw__steps {
  margin: 0;
  padding-left: 20px;
  color: var(--r-color-fg-secondary);
}
.r-raw__steps li {
  margin: 4px 0;
}
.r-raw__steps a {
  color: var(--r-color-brand-primary);
}
.r-raw__note {
  margin: 10px 0 0;
  color: var(--r-color-fg-secondary);
  font-size: 12px;
}
.r-raw__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  width: 100%;
}
.r-raw__spacer {
  flex: 1;
}
</style>
