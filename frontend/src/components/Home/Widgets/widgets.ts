// Home widget registry: single source of truth for the set of
// widgets the rail can render, the toggle that controls each one, and
// the labels surfaced in the reorder list inside Settings. Adding a
// new widget is: ship the component, append a `WidgetDef` entry here,
// add the toggle key in `useUISettings`. Both the `WidgetBar` and the
// settings reorder list pick it up automatically.
import type { Component } from "vue";
import AnniversaryWidget from "./AnniversaryWidget.vue";
import BacklogWidget from "./BacklogWidget.vue";
import CommunityChallengesWidget from "./CommunityChallengesWidget.vue";
import FamilyNightWidget from "./FamilyNightWidget.vue";
import LeaderboardWidget from "./LeaderboardWidget.vue";
import LibraryStatsWidget from "./LibraryStatsWidget.vue";
import MonthWidget from "./MonthWidget.vue";
import PlayingNowWidget from "./PlayingNowWidget.vue";
import RandomPickWidget from "./RandomPickWidget.vue";
import RecentAchievementsWidget from "./RecentAchievementsWidget.vue";
import RequestWidget from "./RequestWidget.vue";
import ScanWidget from "./ScanWidget.vue";

export type WidgetId =
  | "randomPick"
  | "gameOfWeek"
  | "anniversaries"
  | "recentAchievements"
  | "leaderboard"
  | "communityChallenges"
  | "playingNow"
  | "libraryStats"
  | "month"
  | "scan"
  | "request"
  | "familyNight"
  | "backlog";

export interface WidgetDef {
  id: WidgetId;
  /** The component to render. */
  component: Component;
  /** Key in `useUISettings` that controls visibility. */
  enabledKey:
    | "widgetRandomPick"
    | "widgetGameOfWeek"
    | "widgetAnniversaries"
    | "widgetRecentAchievements"
    | "widgetLeaderboard"
    | "widgetCommunityChallenges"
    | "widgetPlayingNow"
    | "widgetLibraryStats"
    | "widgetMonth"
    | "widgetScan"
    | "widgetRequest"
    | "widgetFamilyNight"
    | "widgetBacklog";
  /** i18n key for the user-facing label (settings reorder list). */
  labelKey: string;
  /** Optional MDI icon used in the reorder list. */
  icon: string;
}

export const WIDGETS: readonly WidgetDef[] = [
  {
    id: "randomPick",
    component: RandomPickWidget,
    enabledKey: "widgetRandomPick",
    labelKey: "settings.widget-random-pick",
    icon: "mdi-dice-5-outline",
  },
  {
    id: "gameOfWeek",
    component: RandomPickWidget,
    enabledKey: "widgetGameOfWeek",
    labelKey: "home.widget-game-of-week",
    icon: "mdi-calendar-star",
  },
  {
    id: "anniversaries",
    component: AnniversaryWidget,
    enabledKey: "widgetAnniversaries",
    labelKey: "settings.widget-anniversaries",
    icon: "mdi-calendar-star",
  },
  {
    id: "recentAchievements",
    component: RecentAchievementsWidget,
    enabledKey: "widgetRecentAchievements",
    labelKey: "settings.widget-recent-achievements",
    icon: "mdi-trophy-outline",
  },
  // rommking: this server's RetroAchievements players, this month or all time.
  {
    id: "leaderboard",
    component: LeaderboardWidget,
    enabledKey: "widgetLeaderboard",
    labelKey: "settings.widget-leaderboard",
    icon: "mdi-podium-gold",
  },
  {
    id: "communityChallenges",
    component: CommunityChallengesWidget,
    enabledKey: "widgetCommunityChallenges",
    labelKey: "home.community-challenges",
    icon: "mdi-account-group-outline",
  },
  {
    id: "playingNow",
    component: PlayingNowWidget,
    enabledKey: "widgetPlayingNow",
    labelKey: "settings.widget-playing-now",
    icon: "mdi-access-point",
  },
  {
    id: "libraryStats",
    component: LibraryStatsWidget,
    enabledKey: "widgetLibraryStats",
    labelKey: "settings.widget-library-stats",
    icon: "mdi-chart-box-outline",
  },
  // rommking: fill the rest of the row on wide screens.
  {
    id: "month",
    component: MonthWidget,
    enabledKey: "widgetMonth",
    labelKey: "settings.widget-month",
    icon: "mdi-calendar-month-outline",
  },
  {
    id: "scan",
    component: ScanWidget,
    enabledKey: "widgetScan",
    labelKey: "settings.widget-scan",
    icon: "mdi-radar",
  },
  {
    id: "familyNight",
    component: FamilyNightWidget,
    enabledKey: "widgetFamilyNight",
    labelKey: "home.family-night",
    icon: "mdi-account-group-outline",
  },
  {
    id: "backlog",
    component: BacklogWidget,
    enabledKey: "widgetBacklog",
    labelKey: "home.backlog-next",
    icon: "mdi-playlist-edit",
  },
  {
    id: "request",
    component: RequestWidget,
    enabledKey: "widgetRequest",
    labelKey: "settings.widget-request",
    icon: "mdi-magnify-plus-outline",
  },
];

const WIDGET_IDS = new Set<WidgetId>(WIDGETS.map((w) => w.id));

/** Parses the comma-separated `widgetOrder` setting, drops unknown
 *  IDs, and appends any widgets the user hasn't ranked yet so newly
 *  shipped widgets surface at the end without manual reordering. */
export function parseWidgetOrder(raw: string): WidgetId[] {
  const seen = new Set<WidgetId>();
  const result: WidgetId[] = [];
  for (const part of raw.split(",")) {
    const id = part.trim() as WidgetId;
    if (WIDGET_IDS.has(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  for (const w of WIDGETS) {
    if (!seen.has(w.id)) result.push(w.id);
  }
  return result;
}

/** Inverse of `parseWidgetOrder`: joins back to the storage format. */
export function serializeWidgetOrder(order: readonly WidgetId[]): string {
  return order.join(",");
}
