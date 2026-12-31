<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import GameCover from "@/components/shared/GameCover.vue";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { useVisiblePoll } from "@/composables/useVisiblePoll";
import { RButton } from "@/lib";
import { ROUTES } from "@/plugins/router";
import storeAuth from "@/stores/auth";
import type { SimpleRom } from "@/stores/roms";
import BacklogDialog from "./BacklogDialog.vue";
import WidgetCard from "./WidgetCard.vue";
import {
  loadBacklog,
  nextBacklogGame,
  readBacklog,
  type BacklogEntry,
} from "./backlog";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const router = useRouter();
const auth = storeAuth();
const account = computed(() =>
  auth.scopes.includes("roms.read") && auth.scopes.includes("roms.user.read")
    ? (auth.user?.id ?? null)
    : null,
);
const open = ref(false);
const entries = useUserLocalStorage<BacklogEntry[]>("home.backlog", [], {
  writeDefaults: false,
  serializer: {
    read: (value) => {
      try {
        return readBacklog(JSON.parse(value));
      } catch {
        return [];
      }
    },
    write: (value) => JSON.stringify(readBacklog(value)),
  },
});
const fetchedRoms = ref<SimpleRom[]>([]);
const roms = computed(() => {
  const byId = new Map(fetchedRoms.value.map((rom) => [rom.id, rom]));
  return entries.value.flatMap(({ id }) => {
    const rom = byId.get(id);
    return rom ? [rom] : [];
  });
});
const loading = ref(false);
const failed = ref(false);
const next = computed(() => nextBacklogGame(roms.value));
let controller: AbortController | null = null;

function launch() {
  if (account.value !== null && next.value)
    void router.push({ name: ROUTES.LAUNCH, params: { rom: next.value.id } });
}

async function refresh() {
  controller?.abort();
  const user = account.value;
  fetchedRoms.value = [];
  failed.value = false;
  loading.value = false;
  if (user === null || !entries.value.length) return;
  const request = new AbortController();
  controller = request;
  loading.value = true;
  try {
    const games = await loadBacklog(
      readBacklog(entries.value),
      user,
      request.signal,
    );
    if (controller === request && account.value === user)
      fetchedRoms.value = games;
  } catch {
    if (controller === request && account.value === user) failed.value = true;
  } finally {
    if (controller === request) loading.value = false;
  }
}

watch(
  account,
  () => {
    controller?.abort();
    controller = null;
    fetchedRoms.value = [];
    loading.value = false;
    failed.value = false;
    open.value = false;
    void nextTick(refresh);
  },
  { immediate: true, flush: "sync" },
);
watch(
  () =>
    entries.value
      .map((entry) => entry.id)
      .sort((a, b) => a - b)
      .join(","),
  () => void refresh(),
);
watch(open, () => void refresh());
useVisiblePoll(
  () => {
    if (!open.value) void refresh();
  },
  60_000,
  { immediate: false },
);
onBeforeUnmount(() => {
  controller?.abort();
  controller = null;
});
</script>

<template>
  <WidgetCard
    v-if="account !== null"
    :title="t('home.backlog-next')"
    :loading="loading && !open"
    width="240px"
  >
    <template #action>
      <RButton
        v-if="next"
        icon="mdi-play"
        size="small"
        variant="text"
        :aria-label="t('rom.play')"
        :tooltip="t('rom.play')"
        @click="launch"
      />
      <RButton
        icon="mdi-playlist-edit"
        size="small"
        variant="text"
        :aria-label="t('home.backlog-title')"
        :tooltip="t('home.backlog-title')"
        @click="open = true"
      />
    </template>
    <router-link
      v-if="next"
      class="backlog-widget__game"
      :to="{ name: ROUTES.ROM, params: { rom: next.id } }"
    >
      <GameCover
        :rom="next"
        :title="next.name || next.fs_name"
        :identified="next.is_identified"
        class="backlog-widget__cover"
        responsive
      />
      <div class="backlog-widget__info">
        <strong>{{ next.name || next.fs_name }}</strong>
        <span>{{ next.platform_display_name }}</span>
      </div>
    </router-link>
    <div v-else class="backlog-widget__empty">
      <span>{{
        failed ? t("home.backlog-error") : t("home.backlog-empty")
      }}</span>
      <RButton size="small" variant="outlined" @click="open = true">{{
        t("home.backlog-title")
      }}</RButton>
    </div>
    <BacklogDialog
      v-if="open && account !== null"
      :key="account"
      v-model="open"
      v-model:entries="entries"
      :account="account"
      :roms="roms"
      :loading="loading"
      :failed="failed"
      @refresh="refresh"
    />
  </WidgetCard>
</template>

<style scoped>
.backlog-widget__game {
  display: flex;
  gap: 10px;
  align-items: center;
  min-width: 0;
  color: var(--r-color-fg);
  text-decoration: none;
}
.backlog-widget__cover {
  width: 46px;
  flex: 0 0 46px;
}
.backlog-widget__info {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.backlog-widget__info strong,
.backlog-widget__info span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.backlog-widget__info span,
.backlog-widget__empty {
  font-size: 12px;
  color: var(--r-color-fg-muted);
}
.backlog-widget__empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
</style>
