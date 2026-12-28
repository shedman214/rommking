<script setup lang="ts">
// The password goes to the backend once per link attempt and is cleared after
// it. The backend keeps only a sealed token, for streamed games.
import axios from "axios";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import SettingsSection from "@/components/Settings/SettingsSection.vue";
import { useConfirm } from "@/composables/useConfirm";
import { useSnackbar } from "@/composables/useSnackbar";
import { useSocketEvent } from "@/composables/useSocketEvent";
import { useUISettings } from "@/composables/useUISettings";
import { RButton, RIcon, RSelect, RTag, RTextField } from "@/lib";
import userApi from "@/services/api/user";
import storeAuth from "@/stores/auth";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const auth = storeAuth();
const snackbar = useSnackbar();
const confirm = useConfirm();
const { achievementMode } = useUISettings();

// rommking: Softcore is the default; Hardcore is the stricter RetroAchievements mode.
const achievementModeItems = [
  { title: "Softcore (default)", value: "softcore" },
  { title: "Hardcore", value: "hardcore" },
];

const username = ref(auth.user?.ra_username ?? "");
const password = ref("");
const submitting = ref(false);
const unlinking = ref(false);
const syncing = ref(false);

watch(
  () => auth.user?.ra_username,
  (next) => {
    username.value = next ?? "";
  },
);

// The sync runs as a background job, so its outcome arrives over the socket.
useSocketEvent<{ ok: boolean }>("ra:synced", ({ ok }) => {
  void auth.fetchCurrentUser();
  if (!ok) {
    snackbar.error(t("settings.ra-sync-failed"), { icon: "mdi-close-circle" });
  }
});

const linkedUsername = computed(() => auth.user?.ra_username ?? "");
const hasUsername = computed(() => linkedUsername.value.length > 0);
const isLinked = computed(() => auth.user?.ra_login_stored === true);
// rommking: how the RetroAchievements Want to Play import went.
const wantToPlay = computed(() => auth.user?.ra_want_to_play ?? null);
const busy = computed(
  () => submitting.value || unlinking.value || syncing.value,
);
const canLink = computed(
  () => !busy.value && username.value.trim() !== "" && password.value !== "",
);

function linkErrorMessage(err: unknown): string {
  const status = axios.isAxiosError(err) ? err.response?.status : undefined;
  if (status === 400) return t("settings.ra-link-rejected");
  if (status === 429) return t("settings.ra-link-rate-limited");
  if (status === 504) return t("settings.ra-link-timeout");
  if (status === 502) return t("settings.ra-link-unreachable");
  return t("settings.ra-link-failed");
}

async function link() {
  if (!auth.user || !canLink.value) return;
  submitting.value = true;
  try {
    await userApi.linkRetroAchievements({
      id: auth.user.id,
      username: username.value.trim(),
      password: password.value,
    });
    await auth.fetchCurrentUser();
    snackbar.success(t("settings.ra-linked"), { icon: "mdi-check-bold" });
  } catch (err) {
    // Never log the error object: it carries the request body.
    snackbar.error(linkErrorMessage(err), { icon: "mdi-close-circle" });
    return;
  } finally {
    password.value = "";
    submitting.value = false;
  }
  // Linking queues no sync and may reset progression, so start a full one.
  // A failed sync doesn't undo the link.
  try {
    await userApi.refreshRetroAchievements({
      id: auth.user.id,
      incremental: false,
    });
  } catch {
    snackbar.error(t("settings.ra-sync-failed"), { icon: "mdi-close-circle" });
  }
}

async function unlink() {
  if (!auth.user || busy.value) return;
  const ok = await confirm({
    title: t("settings.ra-unlink-title"),
    body: t("settings.ra-unlink-body"),
    confirmText: t("settings.ra-unlink"),
    tone: "danger",
  });
  if (!ok) return;
  unlinking.value = true;
  try {
    await userApi.unlinkRetroAchievements({ id: auth.user.id });
    await auth.fetchCurrentUser();
    snackbar.success(t("settings.ra-unlinked"), { icon: "mdi-check-bold" });
  } catch (err) {
    console.error(err);
    snackbar.error(t("settings.ra-unlink-failed"), {
      icon: "mdi-close-circle",
    });
  } finally {
    unlinking.value = false;
  }
}

async function sync() {
  if (!auth.user || busy.value) return;
  syncing.value = true;
  try {
    await userApi.refreshRetroAchievements({
      id: auth.user.id,
      incremental: true,
    });
    snackbar.success(t("settings.ra-sync-started"), {
      icon: "mdi-check-bold",
    });
  } catch (err) {
    console.error(err);
    snackbar.error(t("settings.ra-sync-failed"), { icon: "mdi-close-circle" });
  } finally {
    syncing.value = false;
  }
}
</script>

<template>
  <SettingsSection
    :title="t('settings.retroachievements')"
    docs="link-retroachievements"
    icon="mdi-trophy"
  >
    <template #header-actions>
      <RTag
        :prepend-icon="isLinked ? 'mdi-link-variant' : 'mdi-link-variant-off'"
        :tone="isLinked ? 'success' : 'neutral'"
        size="small"
      >
        {{
          isLinked
            ? t("settings.ra-connected", { username: `@${linkedUsername}` })
            : t("settings.ra-not-linked")
        }}
      </RTag>
    </template>
    <template v-if="!isLinked">
      <div class="r-ra__field">
        <RTextField
          v-model="username"
          prefix-label="stacked"
          hide-details
          autocomplete="username"
          :disabled="busy"
          @keyup.enter="link"
        >
          <template #prefix-label>{{ t("settings.username") }}</template>
        </RTextField>
      </div>
      <div class="r-ra__field">
        <RTextField
          v-model="password"
          type="password"
          prefix-label="stacked"
          hide-details
          autocomplete="current-password"
          :disabled="busy"
          @keyup.enter="link"
        >
          <template #prefix-label>{{ t("settings.password") }}</template>
        </RTextField>
      </div>
    </template>
    <p v-if="isLinked" class="r-ra__note">
      {{ t("settings.ra-token-note") }}
    </p>
    <p
      v-if="hasUsername && wantToPlay"
      class="r-ra__note r-ra__wtp"
      data-testid="ra-want-to-play"
    >
      <RIcon icon="mdi-bookmark-multiple-outline" size="14" />
      {{
        wantToPlay.status === "ok"
          ? t("settings.ra-wtp-ok", {
              count: wantToPlay.count ?? 0,
              in_library: wantToPlay.in_library ?? 0,
            })
          : t("settings.ra-wtp-private")
      }}
    </p>
    <div v-if="isLinked" class="r-ra__field r-ra__mode">
      <RSelect
        v-model="achievementMode"
        :items="achievementModeItems"
        prefix-label="stacked"
        hide-details
      >
        <template #prefix-label>
          <RIcon icon="mdi-trophy-variant-outline" size="14" />
          Achievement mode
        </template>
      </RSelect>
      <p class="r-ra__mode-desc">
        <template v-if="achievementMode === 'hardcore'">
          <b>Hardcore:</b> unlocks count as Hardcore on your RetroAchievements
          profile and leaderboards are on. Loading save states is blocked while
          you play (saving to a slot still works), and starting a game from a
          save state plays that session in Softcore.
        </template>
        <template v-else>
          <b>Softcore:</b> everything works as normal: save states, loading them
          and resuming from them. Unlocks count as Softcore on your
          RetroAchievements profile, and leaderboards are off.
        </template>
        Applies to games you stream; it takes effect the next time you press
        Play.
      </p>
    </div>
    <div class="r-ra__actions">
      <RButton
        v-if="!isLinked"
        variant="flat"
        color="primary"
        prepend-icon="mdi-link-variant"
        :loading="submitting"
        :disabled="!canLink"
        @click="link"
      >
        {{ t("settings.ra-link") }}
      </RButton>
      <RButton
        v-if="hasUsername"
        :variant="isLinked ? 'flat' : 'text'"
        :color="isLinked ? 'primary' : undefined"
        prepend-icon="mdi-sync"
        :loading="syncing"
        :disabled="busy"
        @click="sync"
      >
        {{ t("common.sync") }}
      </RButton>
      <RButton
        v-if="isLinked"
        variant="text"
        prepend-icon="mdi-link-variant-off"
        :loading="unlinking"
        :disabled="busy"
        @click="unlink"
      >
        {{ t("settings.ra-unlink") }}
      </RButton>
    </div>
  </SettingsSection>
</template>

<style scoped>
.r-ra__field {
  padding: 14px 16px;
}

.r-ra__note {
  margin: 0;
  padding: 14px 16px;
  font-size: 12px;
  color: var(--r-color-fg-muted);
}

.r-ra__wtp {
  display: flex;
  gap: 6px;
  align-items: flex-start;
}

.r-ra__mode-desc {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--r-color-fg-muted);
}

.r-ra__actions {
  display: flex;
  gap: 10px;
  padding: 14px 16px;
  border-top: 1px solid var(--r-color-border);
}
</style>
