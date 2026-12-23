<script setup lang="ts">
// LanHintBanner (rommking): at home, offer the faster LAN address.
// Through the Cloudflare tunnel a home player's game stream goes out to the
// internet and back, which stutters. The backend says whether this browser
// shares the server's public IP (i.e. is on the home network) and which LAN
// address to use; the strip offers to switch. "Not now" hides it for 30 days
// on this device. Never shown in a game or once already on the LAN address.
import { storeToRefs } from "pinia";
import { computed, onMounted, ref } from "vue";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import { RButton, RIcon } from "@/lib";
import api from "@/services/api";
import storePlaying from "@/stores/playing";

const DISMISS_DAYS = 30;
const dismissedUntil = useUserLocalStorage<number>(
  "romking:lan-hint-dismissed-until",
  0,
);

const { playing } = storeToRefs(storePlaying());
const lanUrl = ref<string | null>(null);

function dismissedNow(): boolean {
  return Number(dismissedUntil.value || 0) > Date.now();
}

const visible = computed(() => !!lanUrl.value && !playing.value);

onMounted(async () => {
  if (dismissedNow()) return;
  try {
    const { data } = await api.get<{
      lan_url: string | null;
      at_home: boolean;
    }>("/rommking/lan-hint");
    if (!data.at_home || !data.lan_url) return;
    if (new URL(data.lan_url).origin === window.location.origin) return;
    lanUrl.value = data.lan_url;
  } catch {
    // No hint is the safe default.
  }
});

function switchNow(): void {
  if (!lanUrl.value) return;
  const { pathname, search, hash } = window.location;
  window.location.assign(lanUrl.value + pathname + search + hash);
}

function dismiss(): void {
  dismissedUntil.value = Date.now() + DISMISS_DAYS * 24 * 60 * 60 * 1000;
  lanUrl.value = null;
}
</script>

<template>
  <div v-if="visible" class="r-lan-hint" role="status">
    <RIcon icon="mdi-home-lightning-bolt-outline" size="18" />
    <span class="r-lan-hint__msg">
      You're on your home network. Switch to the faster home address for
      smoother game streaming.
    </span>
    <span class="r-lan-hint__actions">
      <RButton size="small" variant="flat" color="primary" @click="switchNow">
        Switch
      </RButton>
      <RButton size="small" variant="text" @click="dismiss">Not now</RButton>
    </span>
  </div>
</template>

<style scoped>
.r-lan-hint {
  position: fixed;
  bottom: calc(var(--r-bottom-nav-h, 0px) + 16px);
  left: 50%;
  transform: translateX(-50%);
  z-index: var(--r-z-snackbar);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  width: max-content;
  max-width: calc(100vw - 32px);
  padding: 10px 12px 10px 14px;
  border: 1px solid var(--r-color-border-strong);
  border-radius: 12px;
  background: var(--r-color-toast-bg);
  color: var(--r-color-fg);
  font-size: 13px;
}
.r-lan-hint__msg {
  flex: 1 1 220px;
  min-width: 0;
}
.r-lan-hint__actions {
  display: flex;
  gap: 6px;
  margin-left: auto;
}
html[data-bp~="xs"] .r-lan-hint {
  bottom: calc(var(--r-bottom-nav-h, 64px) + 12px);
}
</style>
