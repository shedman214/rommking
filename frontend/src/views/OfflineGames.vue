<script setup lang="ts">
// rommking: the games kept on this device for offline play.
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useConfirm } from "@/composables/useConfirm";
import { usePageTitle } from "@/composables/usePageTitle";
import { useServerConnection } from "@/composables/useServerConnection";
import { useSnackbar } from "@/composables/useSnackbar";
import { RButton, REmptyState, RIcon } from "@/lib";
import { ROUTES } from "@/plugins/router";
import {
  offlineDownloads,
  offlineGames,
  removeOfflineGame,
  storageEstimate,
  type OfflineGame,
} from "@/utils/offline/offlineGames";
import { offlineSupported } from "@/utils/offline/serviceWorker";
import { playerPath } from "@/utils/playerPath";

const { t, locale } = useI18n();
usePageTitle(() => t("offline.title"));
const confirm = useConfirm();
const snackbar = useSnackbar();
const { isOffline } = useServerConnection();

const games = computed(() => offlineGames());
const downloading = computed(() => Object.entries(offlineDownloads.value));
const supported = offlineSupported();
const storage = ref<{ usage: number; quota: number } | null>(null);

function size(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat(locale.value.replace("_", "-"), {
    maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0,
  }).format(value)} ${units[unit]}`;
}

const totalBytes = computed(() =>
  games.value.reduce((sum, game) => sum + game.bytes, 0),
);

async function refreshStorage() {
  storage.value = await storageEstimate();
}

async function remove(game: OfflineGame) {
  const ok = await confirm({
    title: t("offline.remove-title", { name: game.name }),
    body: t("offline.remove-body"),
    confirmText: t("offline.remove"),
    tone: "danger",
  });
  if (!ok) return;
  await removeOfflineGame(game.romId);
  snackbar.success(t("rom.offline-removed", { name: game.name }), {
    icon: "mdi-cloud-remove-outline",
  });
  void refreshStorage();
}

onMounted(() => void refreshStorage());
</script>

<template>
  <div class="r-og">
    <header class="r-og__head">
      <h1>
        <RIcon icon="mdi-cloud-download-outline" size="26" />
        {{ t("offline.title") }}
      </h1>
      <p class="r-og__sub">{{ t("offline.subtitle") }}</p>
      <p v-if="isOffline" class="r-og__status r-og__status--off" role="status">
        <RIcon icon="mdi-cloud-off-outline" size="16" />
        {{ t("offline.status-offline") }}
      </p>
      <p v-if="games.length" class="r-og__storage">
        {{ t("offline.storage", { used: size(totalBytes) }) }}
        <template v-if="storage">
          ·
          {{
            t("offline.storage-free", {
              free: size(Math.max(0, storage.quota - storage.usage)),
            })
          }}
        </template>
      </p>
    </header>

    <REmptyState
      v-if="!supported"
      icon="mdi-cloud-off-outline"
      :title="t('offline.unsupported')"
      :hint="t('offline.unsupported-hint')"
    />

    <template v-else>
      <ul v-if="downloading.length" class="r-og__list">
        <li
          v-for="[romId, percent] in downloading"
          :key="`dl-${romId}`"
          class="r-og__row"
        >
          <span class="r-og__cover r-og__cover--none">
            <RIcon icon="mdi-cloud-sync-outline" size="20" />
          </span>
          <span class="r-og__text">
            <span class="r-og__name">{{
              t("rom.offline-downloading-progress", { percent })
            }}</span>
            <span class="r-og__bar"
              ><span :style="{ width: `${percent}%` }"
            /></span>
          </span>
        </li>
      </ul>

      <REmptyState
        v-if="!games.length && !downloading.length"
        icon="mdi-cloud-download-outline"
        :title="t('offline.none')"
        :hint="t('offline.none-hint')"
      />

      <ul v-else-if="games.length" class="r-og__list">
        <li v-for="game in games" :key="game.romId" class="r-og__row">
          <RouterLink
            :to="{ name: ROUTES.ROM, params: { rom: game.romId } }"
            class="r-og__game"
          >
            <img
              v-if="game.cover"
              :src="game.cover"
              alt=""
              loading="lazy"
              class="r-og__cover"
            />
            <span v-else class="r-og__cover r-og__cover--none">
              <RIcon icon="mdi-gamepad-variant-outline" size="20" />
            </span>
            <span class="r-og__text">
              <span class="r-og__name">{{ game.name }}</span>
              <span class="r-og__meta"
                >{{ game.platformName }} · {{ size(game.bytes) }}</span
              >
            </span>
          </RouterLink>
          <span class="r-og__actions">
            <RButton
              :to="playerPath(game.romId, 'ejs')"
              prepend-icon="mdi-play"
              size="small"
            >
              {{ t("rom.play") }}
            </RButton>
            <RButton
              variant="text"
              size="small"
              prepend-icon="mdi-cloud-remove-outline"
              :aria-label="t('offline.remove-title', { name: game.name })"
              @click="remove(game)"
            >
              {{ t("offline.remove") }}
            </RButton>
          </span>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.r-og {
  padding: 24px var(--r-row-pad, 24px) 40px;
  max-width: 900px;
  margin: 0 auto;
}
.r-og__head {
  margin-bottom: 16px;
}
.r-og__head h1 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  font-size: 26px;
}
.r-og__sub,
.r-og__storage {
  margin: 4px 0 0;
  color: var(--r-color-fg-secondary);
}
.r-og__status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 10px 0 0;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 13px;
}
.r-og__status--off {
  background: color-mix(in srgb, var(--r-color-warning) 18%, transparent);
}
.r-og__list {
  list-style: none;
  margin: 0 0 16px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.r-og__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--r-color-panel-border);
  border-radius: 12px;
  background: var(--r-color-panel);
}
.r-og__game {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1;
  color: inherit;
  text-decoration: none;
}
.r-og__cover {
  width: 48px;
  height: 64px;
  object-fit: cover;
  border-radius: 6px;
  flex: none;
}
.r-og__cover--none {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--r-color-surface);
}
.r-og__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.r-og__name {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.r-og__meta {
  font-size: 13px;
  color: var(--r-color-fg-secondary);
}
.r-og__bar {
  display: block;
  height: 6px;
  border-radius: 3px;
  background: var(--r-color-surface-hover);
  overflow: hidden;
}
.r-og__bar > span {
  display: block;
  height: 100%;
  background: var(--r-color-brand-primary);
  transition: width 0.3s ease;
}
.r-og__actions {
  display: flex;
  gap: 6px;
  flex: none;
}
html[data-bp~="xs"] .r-og {
  padding: 16px 12px 96px;
}
html[data-bp~="xs"] .r-og__row {
  flex-wrap: wrap;
}
html[data-bp~="xs"] .r-og__actions {
  width: 100%;
  justify-content: flex-end;
}
</style>
