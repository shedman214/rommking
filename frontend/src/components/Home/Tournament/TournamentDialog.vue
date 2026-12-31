<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { RButton, RDialog, RIcon, RSelect, RTextField } from "@/lib";
import TournamentMatch from "./TournamentMatch.vue";
import {
  buildBracket,
  parsePlayers,
  readTournaments,
  recordResult,
  type Tournament,
  undoResult,
  validPlayers,
} from "./tournament";

defineOptions({ inheritAttrs: false });

const open = defineModel<boolean>({ required: true });
const { t } = useI18n();
const tournaments = useUserLocalStorage<Tournament[]>(
  "home.localTournaments",
  [],
  {
    writeDefaults: false,
    serializer: {
      read: readTournaments,
      write: (value) => JSON.stringify(value),
    },
  },
);
const selectedId = ref<number | null>(tournaments.value.at(-1)?.id ?? null);
const creating = ref(tournaments.value.length === 0);
const title = ref<string | number | null>("");
const playersText = ref<string | number | null>("");
const players = computed(() => parsePlayers(String(playersText.value ?? "")));
const current = computed(
  () => tournaments.value.find((item) => item.id === selectedId.value) ?? null,
);
const items = computed(() =>
  [...tournaments.value].reverse().map((item) => ({
    title: `${item.title} (#${item.id})`,
    value: item.id,
  })),
);
const canCreate = computed(
  () =>
    !!String(title.value ?? "").trim() &&
    String(title.value).trim().length <= 80 &&
    validPlayers(players.value),
);
const rounds = computed(() =>
  current.value ? buildBracket(current.value) : [],
);
const champion = computed(() => rounds.value.at(-1)?.[0]?.winner ?? null);

function createTournament() {
  if (!canCreate.value) return;
  const id =
    tournaments.value.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  const tournament: Tournament = {
    id,
    title: String(title.value).trim(),
    players: [...players.value],
    results: [],
  };
  tournaments.value = [...tournaments.value, tournament];
  selectedId.value = id;
  title.value = "";
  playersText.value = "";
  creating.value = false;
}

function replaceTournament(tournament: Tournament) {
  tournaments.value = tournaments.value.map((item) =>
    item.id === tournament.id ? tournament : item,
  );
}

function onResult(matchId: string, scores: [number, number]) {
  if (!current.value) return;
  const next = recordResult(current.value, matchId, scores);
  if (next) replaceTournament(next);
}

function undo() {
  if (current.value) replaceTournament(undoResult(current.value));
}
</script>

<template>
  <RDialog
    v-model="open"
    width="980px"
    icon="mdi-tournament"
    scroll-content
    full-height-on-mobile
  >
    <template #header>{{ t("home.tournament-title") }}</template>
    <template #content>
      <p class="tournament__hint">{{ t("home.tournament-local") }}</p>
      <div v-if="items.length" class="tournament__toolbar">
        <RSelect
          v-model="selectedId"
          :items="items"
          :label="t('home.tournament-title')"
          :disabled="creating"
          searchable
          prefix-label="stacked"
          hide-details
        />
        <RButton
          v-if="!creating"
          prepend-icon="mdi-plus"
          @click="creating = true"
        >
          {{ t("common.create") }}
        </RButton>
      </div>
      <div v-if="creating" class="tournament__form">
        <RTextField
          v-model="title"
          :label="t('home.tournament-game')"
          :maxlength="80"
          prefix-label="stacked"
          hide-details
        />
        <RTextField
          v-model="playersText"
          :label="t('home.tournament-players')"
          multiline
          :rows="6"
          :maxlength="700"
          prefix-label="stacked"
          hide-details
        />
        <p class="tournament__hint">{{ t("home.tournament-invalid") }}</p>
        <div class="tournament__actions">
          <RButton :disabled="!canCreate" @click="createTournament">
            {{ t("common.create") }}
          </RButton>
          <RButton v-if="current" variant="outlined" @click="creating = false">
            {{ t("common.cancel") }}
          </RButton>
        </div>
      </div>
      <template v-else-if="current">
        <div v-if="champion" class="tournament__champion" role="status">
          <RIcon icon="mdi-trophy" size="30" aria-hidden="true" />
          <strong>{{
            t("home.tournament-champion", { name: champion })
          }}</strong>
        </div>
        <p class="tournament__hint">{{ t("home.tournament-rule") }}</p>
        <div class="tournament__bracket">
          <section
            v-for="(round, index) in rounds"
            :key="index"
            class="tournament__round"
          >
            <h3>{{ t("home.tournament-round", { n: index + 1 }) }}</h3>
            <TournamentMatch
              v-for="match in round"
              :key="`${current.id}-${match.id}`"
              :match="match"
              @result="onResult(match.id, $event)"
            />
          </section>
        </div>
        <div class="tournament__actions">
          <RButton
            variant="outlined"
            prepend-icon="mdi-undo"
            :disabled="!current.results.length"
            @click="undo"
          >
            {{ t("home.tournament-undo") }}
          </RButton>
        </div>
      </template>
    </template>
  </RDialog>
</template>

<style scoped>
.tournament__hint {
  color: var(--r-color-fg-muted);
  margin: 0;
}
.tournament__toolbar,
.tournament__actions {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 12px;
}
.tournament__toolbar > :first-child {
  flex: 1;
  min-width: 180px;
}
.tournament__form,
.tournament__round {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.tournament__bracket {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(205px, 1fr));
  gap: 16px;
}
.tournament__round h3 {
  font-size: 14px;
  margin: 0;
  color: var(--r-color-fg-secondary);
}
.tournament__champion {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  color: var(--r-color-brand-primary);
  background: var(--r-color-bg-elevated);
  border: 1px solid var(--r-color-brand-primary);
  border-radius: var(--r-radius-lg);
  overflow-wrap: anywhere;
}
html[data-bp~="xs"] .tournament__bracket {
  grid-template-columns: minmax(0, 1fr);
}
</style>
