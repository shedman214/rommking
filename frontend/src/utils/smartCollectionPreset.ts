// Portable recipes are intentionally smaller than SmartCollectionSchema.
type PlatformRef = { id: number; fs_slug: string };
type Rule = string | boolean | number | string[] | number[];
type Rules = Record<string, Rule>;
const LISTS = new Set(
  "genres franchises collections companies publishers developers age_ratings regions languages player_counts metadata_providers tags game_modes release_types statuses selected_status".split(
    " ",
  ),
);
const BOOLS = new Set(
  "matched favorite duplicate last_played playable missing physical metadata_only owned_on_steam has_ra has_saves has_states verified has_soundtrack group_by_meta_id".split(
    " ",
  ),
);
const MAX_SIZE = 32768;

function invalid(): never {
  throw new Error("Invalid or unsupported collection preset");
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return invalid();
  return value as Record<string, unknown>;
}

function strings(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > 100 ||
    !value.every((v) => typeof v === "string" && v.trim() && v.length <= 400)
  )
    return invalid();
  return value as string[];
}

function rules(
  value: unknown,
  platforms: readonly PlatformRef[],
  exporting: boolean,
): Rules {
  const result: Rules = {};
  for (const [key, v] of Object.entries(object(value))) {
    if (v == null && exporting) continue;
    if (key === "smart_collection_id" && exporting) continue; // ignored by the backend
    if (key === "platform_ids" && exporting) {
      if (!Array.isArray(v) || !v.length || v.length > 100) return invalid();
      result.platform_slugs = strings(
        v.map((id) => {
          const matches = platforms.filter((p) => p.id === id);
          const [match] = matches;
          if (!match || matches.length !== 1) return invalid();
          return match.fs_slug;
        }),
      );
    } else if (key === "platform_slugs" && !exporting) {
      result.platform_ids = strings(v).map((slug) => {
        const matches = platforms.filter((p) => p.fs_slug === slug);
        const [match] = matches;
        if (!match || matches.length !== 1) return invalid();
        return match.id;
      });
    } else if (LISTS.has(key)) {
      result[key] = strings(v);
    } else if (BOOLS.has(key) && typeof v === "boolean") {
      result[key] = v;
    } else if (
      key === "search_term" &&
      typeof v === "string" &&
      v.trim() &&
      v.length <= 400
    ) {
      result[key] = v;
    } else if (
      key.endsWith("_logic") &&
      (LISTS.has(key.slice(0, -6)) || key === "platforms_logic") &&
      (v === "any" ||
        v === "none" ||
        (v === "all" && key !== "platforms_logic"))
    ) {
      result[key] = v;
    } else if (
      typeof v === "number" &&
      Number.isFinite(v) &&
      ((/^average_rating_(min|max)$/.test(key) && v >= 0 && v <= 100) ||
        (/^release_year_(min|max)$/.test(key) &&
          Number.isInteger(v) &&
          v >= 1 &&
          v <= 9999) ||
        (/^hltb_main_story_(min|max)$/.test(key) &&
          Number.isSafeInteger(v) &&
          v >= 0) ||
        (key === "hltb_main_max_hours" && v > 0))
    ) {
      result[key] = v;
    } else {
      return invalid();
    }
  }
  if (
    !Object.keys(result).some(
      (key) => !key.endsWith("_logic") && key !== "group_by_meta_id",
    )
  )
    return invalid();
  for (const prefix of ["average_rating", "release_year", "hltb_main_story"]) {
    const min = result[prefix + "_min"];
    const max = result[prefix + "_max"];
    if (typeof min === "number" && typeof max === "number" && min > max)
      return invalid();
  }
  return result;
}

function nameOf(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 400)
    return invalid();
  return value.trim();
}

export function exportSmartPreset(
  name: string,
  criteria: unknown,
  platforms: readonly PlatformRef[],
): string {
  const text = JSON.stringify(
    {
      format: "romking-smart-collection",
      version: 1,
      name: nameOf(name),
      rules: rules(criteria, platforms, true),
    },
    null,
    2,
  );
  if (text.length > MAX_SIZE) return invalid();
  return text;
}

export function importSmartPreset(
  text: string,
  platforms: readonly PlatformRef[],
) {
  if (text.length > MAX_SIZE) return invalid();
  const data = object(JSON.parse(text));
  if (
    data.format !== "romking-smart-collection" ||
    data.version !== 1 ||
    Object.keys(data).some(
      (key) => !["format", "version", "name", "rules"].includes(key),
    )
  )
    return invalid();
  return {
    name: nameOf(data.name),
    filter_criteria: rules(data.rules, platforms, false),
  };
}
