export const ROUTES = {
  SETUP: "setup",
  LOGIN: "login",
  RESET_PASSWORD: "reset-password",
  REGISTER: "register",
  MAIN: "main",
  HOME: "home",
  MAGAZINE: "magazine",
  SEARCH: "search",
  MUSIC: "music",
  PLATFORM: "platform",
  COLLECTION: "collection",
  VIRTUAL_COLLECTION: "virtual-collection",
  SMART_COLLECTION: "smart-collection",
  ROM: "rom",
  LAUNCH: "launch",
  EMULATORJS: "emulatorjs",
  JSDOS: "jsdos",
  PICO8: "pico8",
  EASYRPG: "easyrpg",
  PARCHMENT: "parchment",
  RUFFLE: "ruffle",
  STREAM: "stream",
  STREAM_DESKTOP: "stream-desktop",
  SCAN: "scan",
  UPLOAD: "upload",
  ACTIVITY: "activity",
  NOTIFICATIONS: "notifications",
  USER_PROFILE: "user-profile",
  USER_INTERFACE: "user-interface",
  LIBRARY_MANAGEMENT: "library-management",
  SCAN_SETTINGS: "scan-settings",
  CONVERSION_SETTINGS: "conversion-settings",
  METADATA_SOURCES: "metadata-sources",
  CLIENT_API_TOKENS: "client-api-tokens",
  DEVICES: "devices",
  ADMINISTRATION: "administration",
  SERVER_STATS: "server-stats",
  LOGS: "logs",
  PAIR: "pair",
  PAIR_DEVICE: "pair-device",
  PLATFORMS_INDEX: "platforms-index",
  COLLECTIONS_INDEX: "collections-index",
  MISSING_FROM_LIBRARY: "missing-from-library",
  WRAPPED: "wrapped",
  // rommking: every screenshot you took, across the library.
  MEMORIES: "memories",
  GAME_GIFTS: "game-gifts",
  HUNT_PLANNER: "hunt-planner",
  GAMER_PROFILE: "gamer-profile",
  MISSING_GAMES: "missing-games",
  // rommking: the illustrated user guide.
  GUIDE: "guide",
  // rommking: release notes, newest first, like Sonarr's Updates page.
  WHATS_NEW: "whats-new",
  OFFLINE_GAMES: "offline-games",
  CONTROLLER_DEBUG: "controller-debug",
  NOT_FOUND: "404",
} as const;

export type RouteName = (typeof ROUTES)[keyof typeof ROUTES];

/** Scopes that open a route; the router sends a user with none of them to the 404 page. */
export const ROUTE_SCOPES: Partial<Record<RouteName, readonly string[]>> = {
  [ROUTES.GAME_GIFTS]: ["roms.user.write"],
  [ROUTES.GAMER_PROFILE]: ["roms.read", "roms.user.read"],
  [ROUTES.MAGAZINE]: ["me.read"],
  [ROUTES.CLIENT_API_TOKENS]: ["me.write"],
  [ROUTES.DEVICES]: ["devices.read"],
  [ROUTES.SCAN]: ["platforms.write", "tasks.run"],
  [ROUTES.UPLOAD]: ["roms.write"],
  [ROUTES.LIBRARY_MANAGEMENT]: ["platforms.write"],
  [ROUTES.SCAN_SETTINGS]: ["platforms.write"],
  [ROUTES.CONVERSION_SETTINGS]: ["platforms.write"],
  [ROUTES.ADMINISTRATION]: ["users.write"],
  [ROUTES.LOGS]: ["logs.read"],
};

const authExemptRoutes = [
  ROUTES.LOGIN,
  ROUTES.SETUP,
  ROUTES.RESET_PASSWORD,
  ROUTES.REGISTER,
  ROUTES.PAIR,
] as const;

type AuthExemptRoute = (typeof authExemptRoutes)[number];

export function isAuthExemptRoute(route: string): route is AuthExemptRoute {
  return (authExemptRoutes as readonly string[]).includes(route);
}
