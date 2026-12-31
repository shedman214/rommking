<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { PlaySessionSchema, RomFiltersDict } from "@/__generated__";
import {
  RButton,
  RDialog,
  RIcon,
  RProgressLinear,
  RSelect,
  RTextField,
} from "@/lib";
import api from "@/services/api";
import appDataApi from "@/services/api/appdata";
import romApi from "@/services/api/rom";
import userApi from "@/services/api/user";
import storeAuth from "@/stores/auth";
import type { SimpleRom } from "@/stores/roms";
import { seriesFinished } from "@/utils/seriesTracker";
import {
  achievementCount,
  deadline,
  inWindow,
  MAX_CHALLENGES,
  MAX_GAMES,
  parseRules,
  playMinutes,
  readChallenge,
  rules,
  type Challenge,
  type ChallengeRules,
  type Goal,
  type Target,
} from "./challenge";

const open = defineModel<boolean>({ required: true });
const { t } = useI18n();
const auth = storeAuth();
const account = auth.user?.id;
const namespace = "romking-challenges";
const challenges = ref<Challenge[]>([]);
const selected = ref<string | null>(null);
const current = computed(() =>
  challenges.value.find((c) => c.id === selected.value),
);
const loading = ref(false);
const loaded = ref(false);
const error = ref(false);
const creating = ref(false);
const name = ref<string | number | null>("");
const target = ref<Target>("game");
const goal = ref<Goal>("achievements");
const selection = ref<string | null>(null);
const amount = ref<string | number | null>(10);
const days = ref<7 | 30>(7);
const search = ref<string | number | null>("");
const games = ref<SimpleRom[]>([]);
const filters = ref<RomFiltersDict | null>(null);
const code = ref<string | number | null>("");
const progress = ref<number | null>(null);
const template = computed(() =>
  rules({
    name: String(name.value ?? ""),
    target: target.value,
    selection: selection.value,
    goal: goal.value,
    amount: Number(amount.value),
    days: days.value,
  }),
);
const options = computed(() => [
  ...(target.value === "game"
    ? games.value.map((rom) => ({
        value: String(rom.id),
        title: `${rom.name ?? rom.fs_name} (${rom.platform_display_name})`,
      }))
    : (
        (target.value === "franchise"
          ? filters.value?.franchises
          : filters.value?.collections) ?? []
      ).map((value) => ({ value, title: value }))),
]);
const canPlaytime = computed(() => auth.scopes.includes("devices.read"));
const goals = computed(() => [
  { value: "achievements", title: t("home.challenge-achievements") },
  { value: "completion", title: t("home.challenge-completions") },
  ...(canPlaytime.value
    ? [{ value: "minutes", title: t("home.challenge-minutes") }]
    : []),
]);
const currentCode = computed(() =>
  current.value ? JSON.stringify(rules(current.value)) : "",
);
const progressLabel = computed(() =>
  current.value && progress.value !== null
    ? t("home.community-progress", {
        earned: progress.value,
        goal: current.value.amount,
      })
    : "",
);
const signedIn = () => account !== undefined && auth.user?.id === account;

async function run(action: () => Promise<void>) {
  if (loading.value || !signedIn()) return;
  loading.value = true;
  error.value = false;
  try {
    await action();
  } catch {
    error.value = true;
  } finally {
    loading.value = false;
  }
}

async function load() {
  await run(async () => {
    const { data } = await appDataApi.fetchAppData();
    const entries = data.entries.filter(
      (entry) => entry.namespace === namespace,
    );
    const values = await Promise.all(
      entries.slice(0, MAX_CHALLENGES).map(async (entry) => {
        const { data: blob } = await appDataApi.fetchAppDataValue(
          namespace,
          entry.key,
        );
        const challenge = readChallenge(JSON.parse(await blob.text()));
        if (!challenge || challenge.id !== entry.key)
          throw new Error("Invalid challenge");
        return challenge;
      }),
    );
    if (!signedIn()) return;
    challenges.value = values.sort((a, b) => b.start - a.start);
    selected.value = challenges.value[0]?.id ?? null;
    loaded.value = true;
    creating.value = !selected.value;
  });
}

async function searchGames() {
  await run(async () => {
    if (target.value === "game") {
      const query = String(search.value ?? "").trim();
      if (!query) return;
      const { data } = await romApi.getRoms({
        searchTerm: query,
        limit: 40,
        withCharIndex: false,
        withRomIdIndex: false,
        withTotal: false,
      });
      if (signedIn()) games.value = data.items;
    } else {
      const { data } = await romApi.getFilterValues({});
      if (signedIn()) filters.value = data;
    }
  });
}

function changeTarget(value: Target) {
  target.value = value;
  selection.value = null;
  games.value = [];
  if (value !== "game" && !filters.value) void searchGames();
}

async function resolve(template: ChallengeRules): Promise<SimpleRom[]> {
  if (template.target === "game")
    return [
      (await romApi.getRomSimple({ romId: Number(template.selection) })).data,
    ];
  const { data } = await romApi.getRoms({
    ...(template.target === "franchise"
      ? { selectedFranchises: [template.selection] }
      : { selectedCollections: [template.selection] }),
    groupByMetaId: true,
    limit: MAX_GAMES,
    withCharIndex: false,
    withRomIdIndex: false,
    withTotal: true,
  });
  if (!data.items.length || data.total == null || data.total > MAX_GAMES)
    throw new Error("Choose a smaller series");
  return data.items;
}

async function create(template: ChallengeRules | null) {
  if (!loaded.value || !template || challenges.value.length >= MAX_CHALLENGES)
    return;
  await run(async () => {
    if (template.goal === "minutes" && !canPlaytime.value)
      throw new Error("Missing device scope");
    const roms = await resolve(template);
    if (!signedIn() || !roms.length) return;
    const finished = roms.filter(seriesFinished).map((rom) => rom.id);
    if (
      template.goal === "completion" &&
      template.amount > roms.length - finished.length
    )
      throw new Error("Not enough unfinished games");
    const challenge: Challenge = {
      ...template,
      id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join(""),
      start: Date.now(),
      romIds: [...new Set(roms.map((rom) => rom.id))],
      finished,
    };
    await appDataApi.putAppData(
      namespace,
      challenge.id,
      new Blob([JSON.stringify(challenge)], { type: "application/json" }),
    );
    if (!signedIn()) return;
    challenges.value = [challenge, ...challenges.value];
    selected.value = challenge.id;
    creating.value = false;
    progress.value = 0;
    code.value = "";
  });
}

async function refresh() {
  const challenge = current.value;
  progress.value = null;
  if (!challenge) return;
  await run(async () => {
    const { data } = await romApi.getRoms({
      romIds: challenge.romIds,
      limit: MAX_GAMES,
      withCharIndex: false,
      withRomIdIndex: false,
      withTotal: false,
    });
    if (!signedIn()) return;
    const roms = data.items.filter((rom) => challenge.romIds.includes(rom.id));
    if (!roms.length) throw new Error("No visible games");
    const now = Date.now();
    let count: number;
    if (challenge.goal === "minutes") {
      const { data: sessions } = await api.get<PlaySessionSchema[]>(
        "/play-sessions",
        {
          params: {
            start_after: new Date(challenge.start).toISOString(),
            end_before: new Date(
              Math.min(now, deadline(challenge)),
            ).toISOString(),
          },
        },
      );
      count = playMinutes(
        sessions,
        challenge,
        new Set(roms.map((rom) => rom.id)),
        now,
      );
    } else if (challenge.goal === "completion") {
      count = roms.filter(
        (rom) =>
          !challenge.finished.includes(rom.id) &&
          seriesFinished(rom) &&
          inWindow(rom.rom_user.updated_at, challenge, now),
      ).length;
    } else {
      const { data: user } = await userApi.fetchCurrentUser();
      if (user?.id !== account || !user?.ra_progression)
        throw new Error("RetroAchievements unavailable");
      const ids = new Set(
        roms
          .filter((rom) => rom.merged_ra_metadata?.hash_match)
          .map((rom) => rom.ra_id),
      );
      const earned = (user.ra_progression.results ?? [])
        .filter((game) => ids.has(game.rom_ra_id))
        .flatMap((game) => game.earned_achievements);
      count = achievementCount(earned, challenge, now);
    }
    if (signedIn() && selected.value === challenge.id) progress.value = count;
  });
}

function selectChallenge(value: string | null) {
  selected.value = value;
  creating.value = false;
  void refresh();
}
onMounted(async () => {
  await load();
  if (current.value) await refresh();
});
</script>

<template>
  <RDialog
    v-model="open"
    width="640"
    icon="mdi-trophy-outline"
    scroll-content
    full-height-on-mobile
  >
    <template #header>{{ t("home.challenge-title") }}</template>
    <template #content>
      <div class="challenge">
        <p>{{ t("home.challenge-note") }}</p>
        <p v-if="error" role="alert">{{ t("home.challenge-error") }}</p>
        <RButton v-if="!loaded" :loading="loading" @click="load">{{
          t("common.loading")
        }}</RButton>
        <template v-else>
          <RSelect
            v-if="challenges.length"
            :model-value="selected"
            :items="challenges.map((c) => ({ value: c.id, title: c.name }))"
            :disabled="loading"
            :label="t('home.challenge-title')"
            prefix-label="stacked"
            hide-details
            @update:model-value="selectChallenge"
          />
          <RButton
            v-if="!creating && challenges.length < MAX_CHALLENGES"
            :disabled="loading"
            prepend-icon="mdi-plus"
            @click="creating = true"
            >{{ t("common.create") }}</RButton
          >
          <template v-if="creating">
            <RTextField
              v-model="name"
              :label="t('common.name')"
              :maxlength="80"
              :disabled="loading"
              prefix-label="stacked"
              hide-details
            />
            <RSelect
              :model-value="target"
              :items="[
                { value: 'game', title: t('common.games') },
                { value: 'franchise', title: t('rom.franchises', 1) },
                { value: 'collection', title: t('rom.collections', 1) },
              ]"
              :disabled="loading"
              prefix-label="stacked"
              hide-details
              @update:model-value="changeTarget"
            />
            <div v-if="target === 'game'" class="challenge__actions">
              <RTextField
                v-model="search"
                :label="t('common.search')"
                :disabled="loading"
                prefix-label="stacked"
                hide-details
                @keydown.enter="searchGames"
              />
              <RButton :loading="loading" @click="searchGames">{{
                t("common.search")
              }}</RButton>
            </div>
            <RSelect
              v-model="selection"
              :items="options"
              :label="t('home.challenge-selection')"
              :disabled="loading"
              searchable
              prefix-label="stacked"
              hide-details
            />
            <RSelect
              v-model="goal"
              :items="goals"
              :disabled="loading"
              prefix-label="stacked"
              hide-details
            />
            <RTextField
              v-model="amount"
              type="number"
              :min="1"
              :label="t('home.challenge-target')"
              :disabled="loading"
              prefix-label="stacked"
              hide-details
            />
            <RSelect
              v-model="days"
              :items="[
                { value: 7, title: t('home.challenge-week') },
                { value: 30, title: t('home.challenge-month') },
              ]"
              :disabled="loading"
              prefix-label="stacked"
              hide-details
            />
            <RButton
              :disabled="
                !template || loading || challenges.length >= MAX_CHALLENGES
              "
              @click="create(template)"
              >{{ t("common.create") }}</RButton
            >
            <RButton
              v-if="current"
              :disabled="loading"
              variant="text"
              @click="creating = false"
              >{{ t("common.cancel") }}</RButton
            >
            <RTextField
              v-model="code"
              :label="t('home.challenge-code')"
              :maxlength="2048"
              :disabled="loading"
              multiline
              :rows="3"
              prefix-label="stacked"
              hide-details
            />
            <RButton
              :disabled="
                !parseRules(String(code ?? '')) ||
                loading ||
                challenges.length >= MAX_CHALLENGES
              "
              @click="create(parseRules(String(code ?? '')))"
              >{{ t("home.challenge-join") }}</RButton
            >
          </template>
          <template v-else-if="current">
            <div class="challenge__status">
              <RIcon
                :icon="
                  progress !== null && progress >= current.amount
                    ? 'mdi-trophy-award'
                    : 'mdi-target'
                "
                size="32"
              />
              <div>
                <b>{{ current.name }}</b>
                <div>
                  {{
                    t(
                      current.goal === "completion"
                        ? "home.challenge-completions"
                        : current.goal === "minutes"
                          ? "home.challenge-minutes"
                          : "home.challenge-achievements",
                    )
                  }}
                </div>
                <div>
                  {{
                    t("home.challenge-deadline", {
                      date: new Date(deadline(current)).toLocaleString(),
                    })
                  }}
                </div>
              </div>
            </div>
            <template v-if="progress !== null">
              <RProgressLinear
                :model-value="Math.min(100, (progress / current.amount) * 100)"
                :height="8"
                :aria-label="progressLabel"
              />
              <span>{{ progressLabel }}</span>
              <b v-if="progress >= current.amount">{{
                t("home.challenge-badge")
              }}</b>
            </template>
            <RButton
              :loading="loading"
              prepend-icon="mdi-refresh"
              @click="refresh"
              >{{ t("home.challenge-refresh") }}</RButton
            >
            <RTextField
              :model-value="currentCode"
              :label="t('home.challenge-code')"
              readonly
              multiline
              :rows="3"
              prefix-label="stacked"
              hide-details
            />
          </template>
        </template>
      </div>
    </template>
    <template #footer>
      <RButton @click="open = false">{{ t("common.close") }}</RButton>
    </template>
  </RDialog>
</template>

<style scoped>
.challenge {
  display: grid;
  gap: var(--r-space-3);
}
.challenge__actions,
.challenge__status {
  display: flex;
  align-items: center;
  gap: var(--r-space-2);
  flex-wrap: wrap;
}
.challenge__status {
  padding: var(--r-space-3);
  border: 1px solid var(--r-color-border);
  border-radius: var(--r-radius-md);
  overflow-wrap: anywhere;
}
</style>
