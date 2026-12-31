// rommking: the rows of the Game Version Comparison, one value per version.
import type { GameVersion } from "@/services/api/versionCompare";

export const VERSION_FIELDS = [
  "platform",
  "regions",
  "languages",
  "revision",
  "size",
  "rating",
  "achievements",
  "verified",
  "play",
  "lastPlayed",
] as const;
export type VersionField = (typeof VERSION_FIELDS)[number];

export type VersionText = {
  none: string;
  yes: string;
  no: string;
  browser: string;
  stream: string;
  notPlayable: string;
  hashMatch: string;
  achievements: (n: number) => string;
  raSet: string;
  bytes: (n: number) => string;
  revision: (rev: string) => string;
  date: (iso: string) => string;
};

export function versionValue(
  version: GameVersion,
  field: VersionField,
  text: VersionText,
): string {
  switch (field) {
    case "platform":
      return version.platform_name;
    case "regions":
      return version.regions.join(", ") || text.none;
    case "languages":
      return version.languages.join(", ") || text.none;
    case "revision":
      return (
        [version.revision && text.revision(version.revision), version.version]
          .filter(Boolean)
          .join(" · ") || text.none
      );
    case "size":
      return version.size_bytes ? text.bytes(version.size_bytes) : text.none;
    case "rating":
      return version.rating == null
        ? text.none
        : `${Math.round(version.rating)}/100`;
    case "achievements": {
      if (version.ra_id == null) return text.none;
      const count =
        version.ra_achievements == null
          ? text.raSet
          : text.achievements(version.ra_achievements);
      return version.ra_hash_match ? `${count} · ${text.hashMatch}` : count;
    }
    case "verified":
      return version.verified ? text.yes : text.no;
    case "play":
      return version.play === "browser"
        ? text.browser
        : version.play === "stream"
          ? text.stream
          : text.notPlayable;
    case "lastPlayed":
      return version.last_played ? text.date(version.last_played) : text.none;
  }
}

/** The fields whose value is not the same for every version. */
export function differingFields(
  versions: readonly GameVersion[],
  text: VersionText,
): VersionField[] {
  return VERSION_FIELDS.filter(
    (field) =>
      new Set(versions.map((v) => versionValue(v, field, text))).size > 1,
  );
}
