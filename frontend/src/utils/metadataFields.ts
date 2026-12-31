// rommking: labels and display values for a game's own metadata keys, as the
// Metadata Manager's history and suggestions show them.
import type { MetadataValue } from "@/services/api/metadataManager";
import { releaseTypeLabelKey } from "@/utils/releaseTypes";

type Translate = (key: string, plural?: number) => string;

const LABELS: Record<string, string> = {
  genres: "rom.genres",
  franchises: "rom.franchises",
  companies: "rom.companies",
  developers: "rom.developers",
  publishers: "rom.publishers",
  game_modes: "rom.game-modes",
  age_ratings: "rom.age-ratings",
  release_types: "rom.release-types",
  youtube_video_id: "rom.youtube-video-id",
  alternative_names: "settings.metadata-field-alternative-names",
  first_release_date: "settings.metadata-field-release-date",
};

export function metadataFieldLabel(field: string, t: Translate): string {
  const key = LABELS[field];
  return key ? t(key, 2) : field.replaceAll("_", " ");
}

function releaseType(value: string, t: Translate): string {
  const key = releaseTypeLabelKey(value);
  const label = t(key);
  return label === key ? value : label;
}

export function metadataValueText(
  field: string,
  value: MetadataValue | undefined,
  t: Translate,
): string {
  if (value === null || value === undefined || value === "") {
    return t("gallery.bulk-edit-automatic");
  }
  if (Array.isArray(value)) {
    if (!value.length) return t("gallery.bulk-edit-automatic");
    return value
      .map((v) => (field === "release_types" ? releaseType(v, t) : v))
      .join(", ");
  }
  if (field === "first_release_date" && typeof value === "number") {
    // Stored in milliseconds; older values may be seconds.
    const ms = value < 1e11 ? value * 1000 : value;
    return new Date(ms).toLocaleDateString();
  }
  return String(value);
}
