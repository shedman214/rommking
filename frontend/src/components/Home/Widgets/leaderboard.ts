// rommking: the /api/achievements/leaderboard row, shared by the Home card
// and its full-leaderboard dialog.
export interface LeaderboardUnlock {
  title: string;
  badge_url: string | null;
  date: string;
  hardcore: boolean;
  game_ra_id: number | null;
  rom_id: number | null;
  rom_name: string | null;
}

export interface LeaderboardRow {
  user_id: number;
  username: string;
  avatar_path: string;
  is_me: boolean;
  unlocks_month: number;
  unlocks_total: number;
  unlocks_hardcore: number;
  games: number;
  beaten: number;
  mastered: number;
  last_unlock: string | null;
  recent: LeaderboardUnlock[];
}
