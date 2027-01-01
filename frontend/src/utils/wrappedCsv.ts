import type { Wrapped } from "@/services/api/wrapped";

function periodLabel(data: Wrapped): string {
  return data.month
    ? `${data.year}-${String(data.month).padStart(2, "0")}`
    : String(data.year);
}

export function wrappedCsvFilename(data: Wrapped): string {
  return `romking-stats-${periodLabel(data)}.csv`;
}

function csvCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  // Prevent spreadsheet formulas in untrusted game or platform names.
  const formula =
    /^[=+@-]/.test(value.trimStart()) ||
    value.startsWith("\t") ||
    value.startsWith("\r") ||
    value.startsWith("\n");
  const escaped = formula ? `'${value}` : value;
  return `"${escaped.replaceAll('"', '""')}"`;
}

export function wrappedCsv(data: Wrapped): string {
  const rows: (string | number)[][] = [
    [
      "period",
      "section",
      "metric",
      "game",
      "platform",
      "bucket",
      "value",
      "unit",
    ],
  ];
  const period = periodLabel(data);
  function add(
    section: string,
    metric: string,
    value: number,
    unit: string,
    game = "",
    platform = "",
    bucket = "",
  ) {
    rows.push([period, section, metric, game, platform, bucket, value, unit]);
  }

  add("summary", "playtime", data.total_ms, "ms");
  add("summary", "games", data.games, "count");
  add("summary", "sessions", data.sessions, "count");
  add("summary", "days_played", data.days_played, "days");
  add("summary", "best_streak", data.best_streak, "days");
  add("summary", "current_streak_all_time", data.current_streak, "days");
  add("summary", "average_session", data.avg_session_ms, "ms");
  if (data.longest_session) {
    const { rom, ms } = data.longest_session;
    add(
      "summary",
      "longest_session",
      ms,
      "ms",
      rom?.name ?? "",
      rom?.platform ?? "",
    );
  }
  for (const { rom, ms, sessions } of data.top_games) {
    add("top_games", "playtime", ms, "ms", rom.name, rom.platform ?? "");
    add(
      "top_games",
      "sessions",
      sessions,
      "count",
      rom.name,
      rom.platform ?? "",
    );
  }
  for (const { name, ms } of data.top_platforms) {
    add("top_platforms", "playtime", ms, "ms", "", name);
  }
  for (const { date, ms } of data.daily_ms) {
    add("daily_utc", "playtime", ms, "ms", "", "", date);
  }
  const weekdays = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ];
  data.weekday_ms.forEach((ms, i) =>
    add("weekday_utc", "playtime", ms, "ms", "", "", weekdays[i]),
  );
  data.hour_ms.forEach((ms, i) =>
    add(
      "hour_utc",
      "playtime",
      ms,
      "ms",
      "",
      "",
      `${String(i).padStart(2, "0")}:00`,
    ),
  );
  if (!data.month) {
    data.month_ms.forEach((ms, i) =>
      add(
        "month_utc",
        "playtime",
        ms,
        "ms",
        "",
        "",
        `${data.year}-${String(i + 1).padStart(2, "0")}`,
      ),
    );
  }
  return (
    "\uFEFF" +
    rows.map((row) => row.map(csvCell).join(",")).join("\r\n") +
    "\r\n"
  );
}
