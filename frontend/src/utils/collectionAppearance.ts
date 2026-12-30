export type CollectionAppearanceKind = "regular" | "smart" | "virtual";

export const COLLECTION_ICONS = [
  { icon: "mdi-bookmark-outline", label: "common.collection" },
  { icon: "mdi-folder-outline", label: "collection.appearance-folder" },
  { icon: "mdi-gamepad-variant-outline", label: "common.games" },
  { icon: "mdi-heart-outline", label: "rom.favorite" },
  { icon: "mdi-trophy-outline", label: "rom.achievements" },
  { icon: "mdi-flash", label: "collection.kind-smart" },
  { icon: "mdi-account-group-outline", label: "rom.game-mode-multiplayer" },
] as const;

export const COLLECTION_STYLES = [
  { id: "mosaic", label: "collection.appearance-mosaic" },
  { id: "folder", label: "collection.appearance-folder" },
  { id: "icon", label: "collection.appearance-icon" },
] as const;

export type CollectionAppearance = {
  style: (typeof COLLECTION_STYLES)[number]["id"];
  icon: (typeof COLLECTION_ICONS)[number]["icon"];
};

export const DEFAULT_COLLECTION_APPEARANCE: CollectionAppearance = {
  style: "mosaic",
  icon: "mdi-bookmark-outline",
};

export function normalizeCollectionAppearance(
  value: unknown,
): CollectionAppearance {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_COLLECTION_APPEARANCE };
  }
  const candidate = value as Partial<CollectionAppearance>;
  return {
    style:
      COLLECTION_STYLES.find((entry) => entry.id === candidate.style)?.id ??
      DEFAULT_COLLECTION_APPEARANCE.style,
    icon:
      COLLECTION_ICONS.find((entry) => entry.icon === candidate.icon)?.icon ??
      DEFAULT_COLLECTION_APPEARANCE.icon,
  };
}
