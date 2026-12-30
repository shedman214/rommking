<script setup lang="ts">
// ShowQRCodeDialog: emitter-driven QR for downloading a single ROM from a
// handheld/phone.
import { useClipboard } from "@vueuse/core";
import { useQRCode } from "@vueuse/integrations/useQRCode";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useCanPlay } from "@/composables/useCanPlay";
import { useEmitterEvent } from "@/composables/useEmitterEvent";
import { RButton, RDialog } from "@/lib";
import type { SimpleRom } from "@/stores/roms";
import { colorCanvas, colorOverlay } from "@/tokens";
import {
  getNintendoDSFiles,
  getDownloadLink,
  isNintendoDSFile,
  isNintendoDSRom,
} from "@/utils";
import { canWriteNfc, launchLink, writeNfcTag } from "@/utils/launchLink";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const show = ref(false);
const rom = ref<SimpleRom | null>(null);
// rommking: "page" opens the game page on the phone that scans it (sign-in
// still applies); "launch" starts the game in one step; "download" is the
// DS/3DS installer link (FBI etc.).
type QrMode = "launch" | "page" | "download";
const mode = ref<QrMode>("page");
const { canPlay } = useCanPlay(() => rom.value);
const canDownload = computed(
  () => !!rom.value?.has_file_on_disk && isNintendoDSRom(rom.value),
);
const pageLink = computed(() =>
  rom.value ? `${window.location.origin}/rom/${rom.value.id}` : "",
);

const downloadLink = computed(() => {
  if (!rom.value) return "";
  const isNDSFile = isNintendoDSFile(rom.value);
  const [dsFile] = getNintendoDSFiles(rom.value);
  return getDownloadLink({
    rom: rom.value,
    fileIDs: isNDSFile || !dsFile ? [] : [dsFile.id],
  });
});

const qrValue = computed(() => {
  if (mode.value === "download" && canDownload.value) return downloadLink.value;
  if (mode.value === "launch" && rom.value) return launchLink(rom.value.id);
  return pageLink.value;
});
// The download link is for the installer app to fetch, not to share.
const shareable = computed(() => mode.value !== "download");
const modes = computed<QrMode[]>(() => [
  ...(canPlay.value ? (["launch"] as const) : []),
  "page",
  ...(canDownload.value ? (["download"] as const) : []),
]);
const header = computed(() =>
  mode.value === "download"
    ? t("rom.qr-scan-to-download")
    : mode.value === "launch"
      ? t("rom.qr-scan-to-launch")
      : t("rom.qr-scan-to-open"),
);

const { copy, copied } = useClipboard({ legacy: true });
const nfcSupported = canWriteNfc();
const nfcState = ref<"idle" | "writing" | "written" | "failed">("idle");
async function writeTag() {
  nfcState.value = "writing";
  try {
    await writeNfcTag(qrValue.value);
    nfcState.value = "written";
  } catch {
    nfcState.value = "failed";
  }
}
watch(qrValue, () => (nfcState.value = "idle"));
const nfcMessage = computed(() => {
  if (!nfcSupported) return t("rom.nfc-unsupported");
  if (nfcState.value === "idle") return "";
  return t(
    {
      writing: "rom.nfc-hold",
      written: "rom.nfc-written",
      failed: "rom.nfc-failed",
    }[nfcState.value],
  );
});

// Rendered at 2x the largest display size so it stays sharp on HiDPI screens.
const qrCode = useQRCode(qrValue, {
  margin: 1,
  width: 600,
  color: {
    dark: colorCanvas.bgDeep,
    light: colorOverlay.emphasisBg,
  },
});
// useQRCode keeps the previous image until the new one resolves; drop it so
// the next ROM never briefly shows the last ROM's code.
watch(qrValue, () => (qrCode.value = ""));

const openHandler = (romToView: SimpleRom) => {
  show.value = true;
  rom.value = romToView;
  // DS games keep opening on the installer QR, as before; playable games
  // open on the launch link.
  mode.value =
    romToView.has_file_on_disk && isNintendoDSRom(romToView)
      ? "download"
      : canPlay.value
        ? "launch"
        : "page";
};
useEmitterEvent("showQRCodeDialog", openHandler);

function closeDialog() {
  show.value = false;
  rom.value = null;
}
</script>

<template>
  <RDialog v-model="show" icon="mdi-qrcode" width="380" @close="closeDialog">
    <template #header>
      <span>{{ header }}</span>
    </template>
    <template #content>
      <div class="r-qr">
        <p v-if="rom" class="r-qr__name" :title="rom.name ?? undefined">
          {{ rom.name }}
        </p>
        <p v-if="rom" class="r-qr__filename" :title="rom.fs_name">
          {{ rom.fs_name }}
        </p>
        <div v-if="modes.length > 1" class="r-qr__modes" role="group">
          <button
            v-for="m in modes"
            :key="m"
            type="button"
            :class="{ on: mode === m }"
            :aria-pressed="mode === m"
            @click="mode = m"
          >
            {{ t(`rom.qr-mode-${m}`) }}
          </button>
        </div>
        <div class="r-qr__code-wrap">
          <img
            v-if="qrCode"
            :src="qrCode"
            :alt="header"
            class="r-qr__code"
          />
        </div>
        <p v-if="mode === 'launch'" class="r-qr__hint">
          {{ t("rom.qr-launch-hint") }}
        </p>
        <div v-if="shareable" class="r-qr__actions">
          <RButton
            variant="outlined"
            size="small"
            :prepend-icon="copied ? 'mdi-check' : 'mdi-link-variant'"
            @click="copy(qrValue)"
          >
            {{ copied ? t("rom.qr-copied") : t("rom.qr-copy-link") }}
          </RButton>
          <RButton
            v-if="nfcSupported"
            variant="outlined"
            size="small"
            prepend-icon="mdi-nfc-variant"
            :loading="nfcState === 'writing'"
            @click="writeTag"
          >
            {{ t("rom.nfc-write") }}
          </RButton>
        </div>
        <p v-if="shareable && nfcMessage" class="r-qr__hint" aria-live="polite">
          {{ nfcMessage }}
        </p>
      </div>
    </template>
  </RDialog>
</template>

<style scoped>
.r-qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 4px;
}

.r-qr__name {
  margin: 0;
  font-size: var(--r-font-size-md);
  font-weight: var(--r-font-weight-semibold);
  color: var(--r-color-fg);
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: center;
}

.r-qr__filename {
  margin: 0;
  font-size: 11px;
  color: var(--r-color-brand-primary);
  font-family: var(--r-font-family-mono, monospace);
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: center;
}

.r-qr__modes {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}
.r-qr__modes button {
  padding: 6px 12px;
  border: 1px solid var(--r-color-border-strong);
  border-radius: 999px;
  background: var(--r-color-surface);
  color: var(--r-color-fg);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.r-qr__modes button.on {
  border-color: var(--r-color-brand-primary);
  background: color-mix(
    in srgb,
    var(--r-color-brand-primary) 22%,
    var(--r-color-surface)
  );
}

.r-qr__code-wrap {
  box-sizing: content-box;
  width: 220px;
  height: 220px;
  margin: 20px 0px 0px;
  padding: 6px;
  background: var(--r-color-overlay-emphasis-bg);
  border-radius: var(--r-radius-md);
  box-shadow: 0 8px 20px color-mix(in srgb, black 35%, transparent);
  display: grid;
  place-items: center;
}

html[data-bp~="lg-and-up"] .r-qr__code-wrap {
  width: 300px;
  height: 300px;
}

.r-qr__hint {
  margin: 8px 0 0;
  max-width: 300px;
  font-size: 12px;
  color: var(--r-color-fg-secondary);
  text-align: center;
}
.r-qr__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-top: 14px;
}

.r-qr__code {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
