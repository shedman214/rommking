import type { RemovableRef } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { effectScope, watch, ref } from "vue";
import type { UserSchema } from "@/__generated__";
import {
  THEME_DAY_START,
  THEME_NIGHT_START,
} from "@/composables/useThemeMode/schedule";
import { useUserLocalStorage } from "@/composables/useUserLocalStorage";
import userApi from "@/services/api/user";
import storeAuth from "@/stores/auth";
import {
  DEFAULT_MONTHLY_GOAL,
  DEFAULT_WEEKLY_GOAL,
} from "@/utils/ascensionGoals";

export const UI_SETTINGS_KEYS = {
  // Language
  locale: { key: "settings.locale", default: "" },

  // Theme
  theme: { key: "settings.theme", default: "auto" },
  themeDayStart: THEME_DAY_START,
  themeNightStart: THEME_NIGHT_START,
  // "#rrggbb", or an empty string for the default palette.
  themeAccent: { key: "settings.themeAccent", default: "" },

  // Home section
  showStats: { key: "settings.showStats", default: true },
  showRecentRoms: { key: "settings.showRecentRoms", default: true },
  showContinuePlaying: { key: "settings.showContinuePlaying", default: true },
  // rommking: games stay in Continue playing this many days after they were
  // last played, then move to the "Back to the save point" row.
  continuePlayingDays: { key: "settings.continuePlayingDays", default: "30" },
  showSavePoint: { key: "settings.showSavePoint", default: true },
  showRecommendations: {
    key: "settings.showRecommendations",
    default: true,
  },
  showPlatforms: { key: "settings.showPlatforms", default: true },
  showCollections: { key: "settings.showCollections", default: true },
  showSmartCollections: {
    key: "settings.showSmartCollections",
    default: false,
  },
  showVirtualCollections: {
    key: "settings.showVirtualCollections",
    default: false,
  },
  virtualCollectionType: {
    key: "settings.virtualCollectionType",
    default: "collection",
  },

  // Home widget bar (v2 only). `showHomeWidgets` is the master toggle
  // for the row; per-widget toggles let users disable individual cards
  // without losing the rest. `librarySnapshotMode` chooses between the
  // compact (3 metrics) and extended (full v1-style: saves/states/
  // screenshots/disk) view of the Library Snapshot widget.
  showHomeWidgets: { key: "settings.showHomeWidgets", default: true },
  widgetRandomPick: { key: "settings.widgetRandomPick", default: true },
  widgetFamilyNight: { key: "settings.widgetFamilyNight", default: true },
  widgetBacklog: { key: "settings.widgetBacklog", default: true },
  widgetGameOfWeek: { key: "settings.widgetGameOfWeek", default: true },
  widgetLibraryStats: {
    key: "settings.widgetLibraryStats",
    default: true,
  },
  widgetAnniversaries: {
    key: "settings.widgetAnniversaries",
    default: true,
  },
  widgetRecentAchievements: {
    key: "settings.widgetRecentAchievements",
    default: true,
  },
  widgetLeaderboard: { key: "settings.widgetLeaderboard", default: true },
  ascensionWeeklyGoal: {
    key: "settings.ascensionWeeklyGoal",
    default: String(DEFAULT_WEEKLY_GOAL),
  },
  ascensionMonthlyGoal: {
    key: "settings.ascensionMonthlyGoal",
    default: String(DEFAULT_MONTHLY_GOAL),
  },
  widgetCommunityChallenges: {
    key: "settings.widgetCommunityChallenges",
    default: true,
  },
  widgetPlayingNow: { key: "settings.widgetPlayingNow", default: true },
  widgetMonth: { key: "settings.widgetMonth", default: true },
  widgetScan: { key: "settings.widgetScan", default: true },
  widgetRequest: { key: "settings.widgetRequest", default: true },
  libraryStatsMode: {
    key: "settings.libraryStatsMode",
    default: "compact",
  },
  // Widget render order: comma-separated list of widget IDs.
  // Persisted as a string in localStorage (the useUISettings helper
  // only handles primitives; consumers parse/serialize at the edges).
  // Unknown IDs are filtered out on read so removing a widget from
  // the registry doesn't leave dangling entries in user storage.
  widgetOrder: {
    key: "settings.widgetOrder",
    default:
      "randomPick,anniversaries,recentAchievements,playingNow,libraryStats",
  },

  // Gallery section
  groupRoms: { key: "settings.groupRoms", default: true },
  showRegions: { key: "settings.showRegions", default: true },
  showLanguages: { key: "settings.showLanguages", default: true },
  showStatus: { key: "settings.showStatus", default: true },
  // v2 game page: the scraped logo in place of the title text.
  showLogoTitle: { key: "settings.showLogoTitle", default: true },
  // rommking: 24-hour clock for dates with times (utils/clock reads it).
  clock24: { key: "settings.clock24", default: false },
  // Game / collection page backdrops: seconds between images ("0" = no rotation).
  backdropInterval: { key: "settings.backdropInterval", default: "10" },
  // Plex-style theme music on game pages (title theme from the soundtrack).
  themeMusic: { key: "settings.themeMusic", default: true },
  themeMusicVolume: { key: "settings.themeMusicVolume", default: "30" },
  // rommking: a game with several theme songs plays its "first" or a "random"
  // one; the game page's track menu can choose differently for one game.
  themeMusicPick: { key: "settings.themeMusicPick", default: "first" },
  // Optional UI effects, separate from game music and achievement sounds.
  uiSoundTheme: { key: "settings.uiSoundTheme", default: "off" },
  uiSoundVolume: { key: "settings.uiSoundVolume", default: "25" },
  // rommking: per-platform button layouts for streamed RetroArch games (JSON).
  controllerRemaps: { key: "settings.controllerRemaps", default: "{}" },
  // rommking: the border picked per game (JSON {romId: key | "off"}), kept on
  // the account so the browser player, game page and streams all use it.
  bezelChoices: { key: "settings.bezelChoices", default: "{}" },
  // rommking: let a gamepad drive the RomKing menus (off = mouse/touch only).
  gamepadNavigation: { key: "settings.gamepadNavigation", default: true },
  // rommking: system icon on game covers: "always" | "hover" | "never".
  platformIcon: { key: "settings.platformIcon", default: "always" },
  // rommking: let other users on this server see my RetroAchievements progress.
  shareAchievements: { key: "settings.shareAchievements", default: true },
  // rommking: new cheats start public (shared with other users) when on.
  shareCheats: { key: "settings.shareCheats", default: false },
  // rommking: RetroAchievements mode for streamed games: "softcore" | "hardcore".
  achievementMode: { key: "settings.achievementMode", default: "softcore" },
  // rommking: the sound played when an achievement unlocks while streaming:
  // "crystal" | "retro" | "trophy" | "pop" | "custom" (the player's upload) | "off".
  achievementSound: { key: "settings.achievementSound", default: "retro" },
  // A different sound each unlock (from the four, plus the player's own).
  achievementSoundRandom: {
    key: "settings.achievementSoundRandom",
    default: false,
  },
  achievementSoundVolume: {
    key: "settings.achievementSoundVolume",
    default: "70",
  },
  // Turn the game down while the sound plays (like a sat-nav over music).
  achievementSoundDuck: { key: "settings.achievementSoundDuck", default: true },
  // Whether the player has uploaded a sound of their own.
  achievementSoundCustom: {
    key: "settings.achievementSoundCustom",
    default: false,
  },
  // rommking: the user confirmed they read the RomKing guide (first login).
  guideAcknowledged: { key: "settings.guideAcknowledged", default: false },
  showActionBar: { key: "settings.showActionBar", default: false },
  showGameTitle: { key: "settings.showGameTitle", default: false },
  similarGamesSource: { key: "settings.similarGamesSource", default: "romm" },
  enable3DEffect: { key: "settings.enable3DEffect", default: false },
  disableAnimations: { key: "settings.disableAnimations", default: false },
  enableExperimentalCache: {
    key: "settings.enableExperimentalCache",
    default: false,
  },
  boxartStyle: { key: "settings.boxartStyle", default: "cover_path" },
  // Per-page boxart styles
  boxartStyleDetails: {
    key: "settings.boxartStyleDetails",
    default: "cover_path",
  },
  boxartStylePlayer: {
    key: "settings.boxartStylePlayer",
    default: "cover_path",
  },

  // Jukebox
  resumeMusic: { key: "settings.resumeMusic", default: false },

  // Achievement Hunt Planner goals, as JSON: [{ "rom_id": 1, "target": "master" }].
  huntGoals: { key: "settings.huntGoals", default: "" },
  // "casual" or "hardcore": which unlocks the Hunt Planner counts.
  huntMode: { key: "settings.huntMode", default: "casual" },

  // Gameplay
  confirmProtectedLaunch: {
    key: "settings.confirmProtectedLaunch",
    default: true,
  },
} as const;

export type UISettingsKey = keyof typeof UI_SETTINGS_KEYS;

// Helper type to extract the default value type for each setting
// Widens literal types to their base types (e.g., true -> boolean, "auto" -> string)
type WidenLiteral<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends boolean
      ? boolean
      : T extends null
        ? string | null
        : T;

type UISettingDefaultType<K extends UISettingsKey> = WidenLiteral<
  (typeof UI_SETTINGS_KEYS)[K]["default"]
>;

// Strongly-typed refs for each UI setting
type UISettingsRefs = {
  [K in UISettingsKey]: RemovableRef<UISettingDefaultType<K>>;
};

// Singleton state to prevent multiple instances
let uiSettingsInstance: ReturnType<typeof createUISettings> | null = null;
const isSyncing = ref(false); // Global flag to prevent sync loops

function createUISettings() {
  const authStore = storeAuth();
  const { user } = storeToRefs(authStore);

  // Get all localStorage refs
  const localStorageRefs = Object.fromEntries(
    Object.entries(UI_SETTINGS_KEYS).map(([name, config]) => [
      name,
      useUserLocalStorage(config.key, config.default),
    ]),
  ) as UISettingsRefs;

  // Initialize settings from backend user data
  function initialize() {
    const userWithSettings = user.value as UserSchema | null;
    if (!userWithSettings?.ui_settings) return;

    isSyncing.value = true;
    const backendSettings = userWithSettings.ui_settings;

    // Sync backend settings to localStorage
    Object.entries(localStorageRefs).forEach(([key, ref]) => {
      if (key in backendSettings) {
        ref.value = backendSettings[key as UISettingsKey];
      }
    });

    // Use nextTick-like delay to ensure all updates are done
    setTimeout(() => {
      isSyncing.value = false;
    }, 50);
  }

  // Collect current settings from localStorage
  function collectSettings(): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(localStorageRefs).map(([key, ref]) => [key, ref.value]),
    );
  }

  const saveUISettings = async () => {
    if (!user.value || isSyncing.value) return;

    const currentSettings = collectSettings();

    try {
      const { data } = await userApi.updateUser({
        id: user.value.id,
        ui_settings: JSON.stringify(currentSettings),
      } as Partial<UserSchema> & { ui_settings: string });

      // Update the user in the store with the new settings (without triggering sync)
      isSyncing.value = true;
      const dataWithSettings = data as UserSchema;
      if (dataWithSettings.ui_settings) {
        authStore.setCurrentUser(data);
      }
      setTimeout(() => {
        isSyncing.value = false;
      }, 50);
    } catch (error) {
      console.error("Failed to save UI settings to backend:", error);
    }
  };

  // Watch all localStorage refs for changes (only set up once)
  Object.values(localStorageRefs).forEach((ref) => {
    watch(ref, () => {
      if (!isSyncing.value) {
        void saveUISettings();
      }
    });
  });

  // Watch user changes to initialize settings
  watch(
    user,
    (newUser) => {
      const userWithSettings = newUser as UserSchema | null;
      if (userWithSettings?.ui_settings) {
        initialize();
      }
    },
    { immediate: true },
  );

  return {
    ...localStorageRefs,
    initialize: initialize,
    saveUISettings: () => saveUISettings(),
  };
}

export function useUISettings() {
  // Return singleton instance
  if (!uiSettingsInstance) {
    uiSettingsInstance = effectScope(true).run(createUISettings)!;
  }
  return uiSettingsInstance;
}
