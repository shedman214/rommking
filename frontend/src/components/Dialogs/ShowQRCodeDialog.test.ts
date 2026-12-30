import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import mitt, { type Emitter } from "mitt";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { rom } from "@/components/Gallery/listRowFixture";
import type { SimpleRom } from "@/stores/roms";
import type { Events } from "@/types/emitter";
import ShowQRCodeDialog from "./ShowQRCodeDialog.vue";

// Each encode waits for releaseQR() so a test can look between the link
// changing and the new image arriving.
const { toDataURL, releaseQR } = vi.hoisted(() => {
  let pending: Array<() => void> = [];
  return {
    toDataURL: vi.fn(
      (text: string) =>
        new Promise<string>((resolve) =>
          pending.push(() => resolve(`qr:${text}`)),
        ),
    ),
    releaseQR: () => {
      pending.forEach((resolve) => resolve());
      pending = [];
    },
  };
});

vi.mock("vue-i18n");

const { canPlay, writeNfcTag, nfc } = vi.hoisted(() => ({
  canPlay: { value: false },
  writeNfcTag: vi.fn(),
  nfc: { supported: false },
}));
vi.mock("@/composables/useCanPlay", () => ({
  useCanPlay: () => ({ canPlay }),
}));
vi.mock("@/utils/launchLink", () => ({
  launchLink: (id: number) => `launch-${id}`,
  canWriteNfc: () => nfc.supported,
  writeNfcTag,
}));
const copy = vi.fn();
vi.mock("@vueuse/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vueuse/core")>()),
  useClipboard: () => ({ copy, copied: ref(false) }),
}));

vi.mock("qrcode", () => ({ default: { toDataURL } }));

vi.mock("@/utils", () => ({
  isNintendoDSFile: () => true,
  getNintendoDSFiles: () => [],
  getDownloadLink: ({ rom }: { rom: SimpleRom }) => `link-${rom.id}`,
  // rommking: rom 3 stands for a non-DS game (QR opens its page).
  isNintendoDSRom: (r: SimpleRom) => r.id !== 3,
}));

function mountDialog(): { wrapper: VueWrapper; emitter: Emitter<Events> } {
  const emitter = mitt<Events>();
  const wrapper = mount(ShowQRCodeDialog, {
    global: {
      provide: { emitter },
      stubs: {
        RButton: {
          template: '<button class="r-btn" @click="$emit(\'click\')"><slot /></button>',
        },
        RDialog: {
          props: { modelValue: { type: Boolean, default: false } },
          template: '<div v-if="modelValue"><slot name="content" /></div>',
        },
      },
    },
  });
  return { wrapper, emitter };
}

describe("ShowQRCodeDialog", () => {
  beforeEach(() => {
    canPlay.value = false;
    nfc.supported = false;
    vi.clearAllMocks();
  });

  it("encodes the ROM's download link", async () => {
    const { wrapper, emitter } = mountDialog();

    emitter.emit("showQRCodeDialog", rom({ id: 1 }));
    await flushPromises();
    releaseQR();
    await flushPromises();

    expect(wrapper.get(".r-qr__code").attributes("src")).toBe("qr:link-1");
  });

  it("never shows the previous ROM's code while the next one encodes", async () => {
    const { wrapper, emitter } = mountDialog();
    emitter.emit("showQRCodeDialog", rom({ id: 1 }));
    await flushPromises();
    releaseQR();
    await flushPromises();

    emitter.emit("showQRCodeDialog", rom({ id: 2 }));
    await flushPromises();
    expect(wrapper.find(".r-qr__code").exists()).toBe(false);

    releaseQR();
    await flushPromises();
    expect(wrapper.get(".r-qr__code").attributes("src")).toBe("qr:link-2");
  });

  it("encodes the game page for a non-DS game", async () => {
    const { wrapper, emitter } = mountDialog();
    emitter.emit("showQRCodeDialog", rom({ id: 3 }));
    await flushPromises();
    releaseQR();
    await flushPromises();
    expect(wrapper.get(".r-qr__code").attributes("src")).toBe(
      `qr:${window.location.origin}/rom/3`,
    );
  });

  it("opens a playable game on its launch link", async () => {
    canPlay.value = true;
    const { wrapper, emitter } = mountDialog();
    emitter.emit("showQRCodeDialog", rom({ id: 3 }));
    await flushPromises();
    releaseQR();
    await flushPromises();
    expect(wrapper.get(".r-qr__code").attributes("src")).toBe("qr:launch-3");
    const modes = wrapper.findAll(".r-qr__modes button").map((b) => b.text());
    expect(modes).toEqual(["rom.qr-mode-launch", "rom.qr-mode-page"]);
    expect(wrapper.text()).toContain("rom.qr-launch-hint");
  });

  it("copies the shown link", async () => {
    canPlay.value = true;
    const { wrapper, emitter } = mountDialog();
    emitter.emit("showQRCodeDialog", rom({ id: 3 }));
    await flushPromises();
    await wrapper.get(".r-qr__actions .r-btn").trigger("click");
    expect(copy).toHaveBeenCalledWith("launch-3");
  });

  it("explains where tags can be written when Web NFC is missing", async () => {
    const { wrapper, emitter } = mountDialog();
    emitter.emit("showQRCodeDialog", rom({ id: 3 }));
    await flushPromises();
    expect(wrapper.findAll(".r-qr__actions .r-btn")).toHaveLength(1);
    expect(wrapper.text()).toContain("rom.nfc-unsupported");
  });

  it("writes the launch link to an NFC tag", async () => {
    canPlay.value = true;
    nfc.supported = true;
    writeNfcTag.mockResolvedValue(undefined);
    const { wrapper, emitter } = mountDialog();
    emitter.emit("showQRCodeDialog", rom({ id: 3 }));
    await flushPromises();
    await wrapper.findAll(".r-qr__actions .r-btn")[1]!.trigger("click");
    await flushPromises();
    expect(writeNfcTag).toHaveBeenCalledWith("launch-3");
    expect(wrapper.text()).toContain("rom.nfc-written");
  });

  it("offers no copy or NFC for the installer download link", async () => {
    const { wrapper, emitter } = mountDialog();
    emitter.emit("showQRCodeDialog", rom({ id: 1 }));
    await flushPromises();
    expect(wrapper.find(".r-qr__actions").exists()).toBe(false);
  });
});
