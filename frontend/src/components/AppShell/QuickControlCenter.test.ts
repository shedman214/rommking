import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";
import QuickControlCenter from "./QuickControlCenter.vue";

vi.mock("vue-i18n");
vi.mock("@/components/Settings/UiSoundSettings.vue", () => ({
  default: { template: "<div />" },
}));
vi.mock("@/lib", () => ({
  RButton: { template: "<button><slot /></button>" },
  RDialog: { template: "<div><slot name='content' /></div>" },
  RSlider: { template: "<input />" },
}));
vi.mock("@/components/Settings/SettingsToggleRow.vue", () => ({
  default: {
    props: ["modelValue", "title", "disabled"],
    emits: ["update:modelValue"],
    template:
      "<button :disabled='disabled' @click='$emit(\"update:modelValue\", !modelValue)'>{{ title }}</button>",
  },
}));
vi.mock("@/plugins/router", () => ({ ROUTES: { USER_INTERFACE: "ui" } }));

const theme = ref("auto");
const gamepadNavigation = ref(true);
const achievementMode = ref("softcore");
const themeMusic = ref(true);
const reducedMotion = ref(false);
const savedLayout = ref("");
const legacyCinema = ref(true);
const quality = ref("auto");
const gameAccentEnabled = ref(false);
const auth = reactive({
  scopes: ["me.write", "roms.read"],
  user: { ra_login_stored: true },
});
const streaming = reactive({
  configLoaded: true,
  isEnabled: true,
  containerForPlatform: (slug: string) =>
    slug === "snes" || slug === "secret" ? {} : null,
  availabilityFor: () => ({ total: 2, free: 1, online: 2 }),
  refreshAvailability: vi.fn(),
});
const player = reactive({
  volume: 0.5,
  muted: false,
  setVolume: vi.fn(),
  toggleMute: vi.fn(),
});
vi.mock("@/composables/useUISettings", () => ({
  useUISettings: () => ({
    theme,
    gamepadNavigation,
    achievementMode,
    themeMusic,
  }),
}));
vi.mock("@/composables/useReducedMotion", () => ({
  useReducedMotion: () => ({ enabled: reducedMotion }),
}));
vi.mock("@/composables/useUserLocalStorage", () => ({
  useUserLocalStorage: (key: string) => {
    if (key === "settings.gameArtworkAccent") return gameAccentEnabled;
    if (key === "settings.homeLayout") return savedLayout;
    if (key === "settings.homeCinema") return legacyCinema;
    return quality;
  },
}));
vi.mock("@/stores/auth", () => ({ default: () => auth }));
vi.mock("@/stores/platforms", () => ({
  default: () => ({
    filledPlatforms: [
      { slug: "snes", display_name: "Super Nintendo" },
      { slug: "snes", display_name: "Duplicate" },
      { slug: "ps4", display_name: "Disabled platform" },
    ],
  }),
}));
vi.mock("@/islands/streaming/store", () => ({
  useStreamingStore: () => streaming,
}));
vi.mock("@/islands/music/store", () => ({ default: () => player }));

function mountControls() {
  return mount(QuickControlCenter, { props: { modelValue: true } });
}

describe("QuickControlCenter", () => {
  beforeEach(() => {
    auth.scopes = ["me.write", "roms.read"];
    auth.user.ra_login_stored = true;
    theme.value = "auto";
    savedLayout.value = "";
    quality.value = "auto";
    gameAccentEnabled.value = false;
    achievementMode.value = "softcore";
    reducedMotion.value = false;
    streaming.isEnabled = true;
  });

  it("writes the shared layout, theme, quality and achievement preferences", async () => {
    const wrapper = mountControls();
    const click = async (label: string) => {
      await wrapper
        .findAll("button")
        .find((b) => b.text() === label)!
        .trigger("click");
    };
    await click("settings.theme-schedule");
    expect(theme.value).toBe("schedule");
    await click("settings.theme-dark");
    await click("home.layout-handheld");
    await click("settings.quick-quality-sharp");
    await click("settings.quick-hardcore");
    await click("settings.reduced-motion");
    await click("settings.theme-game-accent");
    expect(theme.value).toBe("dark");
    expect(savedLayout.value).toBe("handheld");
    expect(quality.value).toBe("sharp");
    expect(achievementMode.value).toBe("hardcore");
    expect(reducedMotion.value).toBe(true);
    expect(gameAccentEnabled.value).toBe(true);
    wrapper.unmount();
  });

  it("only shows visible configured stations once and hides unlinked mode", () => {
    auth.user.ra_login_stored = false;
    const wrapper = mountControls();
    expect(wrapper.findAll(".r-quick__stations li")).toHaveLength(1);
    expect(wrapper.text()).toContain("Super Nintendo");
    expect(wrapper.text()).not.toContain("Duplicate");
    expect(wrapper.text()).not.toContain("Disabled platform");
    expect(wrapper.text()).not.toContain("settings.quick-hardcore");
    expect(wrapper.text()).toContain("settings.ra-not-linked");
    wrapper.unmount();
  });

  it("does not expose station details without browsing scopes", () => {
    auth.scopes = ["me.write"];
    const wrapper = mountControls();
    expect(wrapper.find(".r-quick__stations").exists()).toBe(false);
    wrapper.unmount();
  });
});
