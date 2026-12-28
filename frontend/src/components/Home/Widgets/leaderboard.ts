// rommking: the /api/achievements/leaderboard row, shared by the Home card
// and its full-leaderboard dialog.
// Which unlocks the RomKing board ranks by.
export type LeaderboardPeriod = "week" | "month" | "all";
export const LEADERBOARD_PERIODS: LeaderboardPeriod[] = [
  "week",
  "month",
  "all",
];

export function periodScore(row: LeaderboardRow, period: LeaderboardPeriod) {
  if (period === "week") return row.unlocks_week ?? 0;
  return period === "all" ? row.unlocks_total : row.unlocks_month;
}

export interface LeaderboardUnlock {
  title: string;
  badge_url: string | null;
  date: string;
  hardcore: boolean;
  game_ra_id: number | null;
  rom_id: number | null;
  rom_name: string | null;
}

export interface LeaderboardRecentGame {
  ra_id: number;
  title: string;
  console: string | null;
  icon_url: string | null;
  last_played: string | null;
  achievements_total: number;
  achievements_earned: number;
  achievements_earned_hardcore: number;
  points_total: number;
  points_earned: number;
  rom_id: number | null;
}

// The player's RetroAchievements profile as of their last sync.
export interface LeaderboardProfile {
  user: string;
  profile_url: string;
  // Only set when it differs from the RomKing picture.
  user_pic_url: string | null;
  member_since: string | null;
  points_softcore: number;
  points_hardcore: number;
  true_points: number;
  rich_presence: string | null;
  rich_presence_date: string | null;
  status: string | null;
  motto: string | null;
  recently_played: LeaderboardRecentGame[];
  // Hardcore rank on RetroAchievements; null until they have Hardcore points.
  rank?: number | null;
  total_ranked?: number | null;
}

// One of RetroAchievements' top 10 players (by Hardcore points).
export interface RATopUser {
  rank: number;
  user: string;
  profile_url: string;
  user_pic_url: string | null;
  points_hardcore: number;
  true_points: number;
}

export interface LeaderboardRow {
  user_id: number;
  username: string;
  avatar_path: string;
  is_me: boolean;
  // Unlocks since Monday (UTC); older servers don't send it.
  unlocks_week?: number;
  unlocks_month: number;
  unlocks_total: number;
  unlocks_hardcore: number;
  games: number;
  beaten: number;
  mastered: number;
  last_unlock: string | null;
  recent: LeaderboardUnlock[];
  ra?: LeaderboardProfile | null;
}
