// rommking: "Wrapped" — your playtime summary for a year or a month.
import api from "@/services/api";

export interface WrappedRom {
  id: number;
  name: string;
  platform: string | null;
  cover: string | null;
}

export interface Wrapped {
  year: number;
  month: number;
  years: number[];
  total_ms: number;
  sessions: number;
  avg_session_ms: number;
  current_streak: number;
  games: number;
  days_played: number;
  best_streak: number;
  longest_session: { ms: number; rom: WrappedRom | null } | null;
  top_games: { rom: WrappedRom; ms: number; sessions: number }[];
  top_platforms: { name: string; ms: number }[];
  weekday_ms: number[];
  month_ms: number[];
  hour_ms: number[];
  daily_ms: { date: string; ms: number }[];
}

async function getWrapped(year = 0, month = 0): Promise<Wrapped> {
  const { data } = await api.get<Wrapped>("/wrapped", {
    params: { year, month },
  });
  return data;
}

export default { getWrapped };
