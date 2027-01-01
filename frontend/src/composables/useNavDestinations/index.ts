// useNavDestinations: single source of truth for the four primary
// content destinations (Home / Platforms / Collections / Search) and the
// route-path → active-tab derivation. Shared by `AppNav` (desktop top
// pill) and `BottomNav` (mobile bottom bar) so the two never drift in
// labels, icons, ordering, or active-state logic.
//
// Highlighting is derived from `route.path` (not route names) so gallery
// subroutes (e.g. `/rom/:id` reached from a platform) still light up
// their parent destination.
import { computed } from "vue";
import type { ComputedRef } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";

export type NavDestinationId =
  | "home"
  | "magazine"
  | "platforms"
  | "collections"
  | "search"
  | "missing"
  | "stats"
  | "guide"
  | "whatsnew";

export interface NavDestination {
  id: NavDestinationId;
  label: string;
  // Mirrors `label`; RSegmentedControl sets it as each link's `aria-label`.
  ariaLabel: string;
  icon: string;
  to: string;
}

// Tab order and targets. useGamepad's LB/RB cycles through the same list.
export const NAV_TARGETS: readonly { id: NavDestinationId; to: string }[] = [
  { id: "home", to: "/" },
  { id: "magazine", to: "/magazine" },
  { id: "platforms", to: "/platforms" },
  { id: "collections", to: "/collections" },
  { id: "search", to: "/search" },
  // rommking: games whose files are gone, with Request for everyone.
  { id: "missing", to: "/missing-games" },
  // rommking: your playtime stats (Wrapped) and Gamer profile.
  { id: "stats", to: "/wrapped" },
  // rommking: how to use RomKing, with pictures.
  { id: "guide", to: "/guide" },
  // rommking: release notes, like Sonarr's Updates page.
  { id: "whatsnew", to: "/whats-new" },
];

const NAV_META: Record<NavDestinationId, { labelKey: string; icon: string }> = {
  home: { labelKey: "common.home", icon: "mdi-home-outline" },
  magazine: { labelKey: "magazine.nav", icon: "mdi-newspaper-variant-outline" },
  platforms: { labelKey: "common.platforms", icon: "mdi-controller" },
  // Same glyph GameCard uses for its "add to collection" action:
  // keeps the icon stable across every generic "Collections" surface.
  collections: { labelKey: "common.collections", icon: "mdi-bookmark-outline" },
  search: { labelKey: "common.search", icon: "mdi-magnify" },
  missing: { labelKey: "missingGames.nav", icon: "mdi-file-question" },
  stats: { labelKey: "wrapped.nav", icon: "mdi-chart-box-outline" },
  guide: { labelKey: "common.guide", icon: "mdi-book-open-variant" },
  whatsnew: { labelKey: "common.release-notes", icon: "mdi-party-popper" },
};

/** Left out of the phone tab bar, which is full; phones reach them from the
 * user menu instead. The top bar keeps every tab and scrolls when narrow. */
export const PHONE_HIDDEN: readonly NavDestinationId[] = [
  "stats",
  "guide",
  "whatsnew",
];

/** Filled glyphs the bottom tab bar uses, as Apple's tab bar guidance prefers. */
export const NAV_FILLED_ICONS: Partial<Record<NavDestinationId, string>> = {
  home: "mdi-home",
  magazine: "mdi-newspaper-variant",
  collections: "mdi-bookmark",
};

// `path` is `base` itself or a page under it, so "/platform-x" isn't.
function isUnder(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

/** The destination `path` belongs to; gallery sub-routes count as their parent. */
export function navDestinationAt(path: string): NavDestinationId | null {
  if (path === "/") return "home";
  if (isUnder(path, "/magazine")) return "magazine";
  if (isUnder(path, "/platforms") || isUnder(path, "/platform")) {
    return "platforms";
  }
  if (isUnder(path, "/collections") || isUnder(path, "/collection")) {
    return "collections";
  }
  if (isUnder(path, "/search")) return "search";
  if (isUnder(path, "/missing-games")) return "missing";
  if (isUnder(path, "/wrapped") || isUnder(path, "/gamer-profile"))
    return "stats";
  if (isUnder(path, "/guide")) return "guide";
  if (isUnder(path, "/whats-new")) return "whatsnew";
  return null;
}

export function useNavDestinations(): {
  destinations: ComputedRef<NavDestination[]>;
  activeId: ComputedRef<NavDestinationId | null>;
} {
  const { t } = useI18n();
  const route = useRoute();

  const destinations = computed<NavDestination[]>(() =>
    NAV_TARGETS.map(({ id, to }) => {
      const { labelKey, icon } = NAV_META[id];
      const label = t(labelKey);
      return { id, label, ariaLabel: label, icon, to };
    }),
  );

  const activeId = computed(() => navDestinationAt(route.path));

  return { destinations, activeId };
}
