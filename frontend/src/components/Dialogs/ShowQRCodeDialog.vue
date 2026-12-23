<script setup lang="ts">
// ShowQRCodeDialog: emitter-driven QR for downloading a single ROM from a
// handheld/phone.
import { useQRCode } from "@vueuse/integrations/useQRCode";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useEmitterEvent } from "@/composables/useEmitterEvent";
import { RDialog } from "@/lib";
import type { SimpleRom } from "@/stores/roms";
import { colorCanvas, colorOverlay } from "@/tokens";
import {
  getNintendoDSFiles,
  getDownloadLink,
  isNintendoDSFile,
  isNintendoDSRom,
} from "@/utils";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const show = ref(false);
const rom = ref<SimpleRom | null>(null);
// rommking: "page" opens the game page on the phone that scans it (sign-in
// still applies); "download" is the DS/3DS installer link (FBI etc.).
const mode = ref<"page" | "download">("page");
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

const qrValue = computed(() =>
  mode.value === "download" && canDownload.value
    ? downloadLink.value
    : pageLink.value,
);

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
  // DS games keep opening on the installer QR, as before.
  mode.value =
    romToView.has_file_on_disk && isNintendoDSRom(romToView)
      ? "download"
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
      <span>{{
        mode === "download"
          ? t("rom.qr-scan-to-download")
          : "Scan to open this game"
      }}</span>
    </template>
    <template #content>
      <div class="r-qr">
        <p v-if="rom" class="r-qr__name" :title="rom.name ?? undefined">
          {{ rom.name }}
        </p>
        <p v-if="rom" class="r-qr__filename" :title="rom.fs_name">
          {{ rom.fs_name }}
        </p>
        <div v-if="canDownload" class="r-qr__modes" role="group">
          <button
            type="button"
            :class="{ on: mode === 'page' }"
            :aria-pressed="mode === 'page'"
            @click="mode = 'page'"
          >
            Game page
          </button>
          <button
            type="button"
            :class="{ on: mode === 'download' }"
            :aria-pressed="mode === 'download'"
            @click="mode = 'download'"
          >
            Download
          </button>
        </div>
        <div class="r-qr__code-wrap">
          <img
            v-if="qrCode"
            :src="qrCode"
            :alt="
              mode === 'download'
                ? t('rom.qr-scan-to-download')
                : 'QR code to open this game'
            "
            class="r-qr__code"
          />
        </div>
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

.r-qr__code {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
