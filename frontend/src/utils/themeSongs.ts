// rommking: shared helpers for a game's theme songs (the theme-music slot of
// resolved_artwork), used by the game page's music menu, the page-art dialog
// and the Media tab's Theme music panel.

export type ThemeSong = {
  url: string;
  file_name?: string | null;
  file_id?: number | null;
  label?: string | null;
};

/** Uploaded songs can be removed; Preludarr's and a theme.mp3 in the game's
 * own folder are managed where they live. */
export function isUploadedTheme(song: ThemeSong): boolean {
  return !song.file_id && /^theme(-|\.)/.test(song.file_name ?? "");
}

/** The song's title: its original title when kept, one made from the stored
 * file name, Preludarr's, or "Custom theme 2" and so on. */
export function themeSongTitle(
  song: Pick<ThemeSong, "file_name" | "label">,
  index: number,
  names: { custom: string; preludarr: string },
): string {
  if (song.label) return song.label;
  if (song.file_name === "preludarr") return names.preludarr;
  const named = /^theme-\d+-(.+)\.[a-z0-9]+$/i.exec(song.file_name ?? "")?.[1];
  if (named) return named.replace(/-/g, " ");
  return index === 0 ? names.custom : `${names.custom} ${index + 1}`;
}
