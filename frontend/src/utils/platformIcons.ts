import shippedIcons from "virtual:platform-icons";
import { reactive } from "vue";

const PLATFORM_ICON_DIR = "/assets/platforms";
export const DEFAULT_PLATFORM_ICON = `${PLATFORM_ICON_DIR}/default.svg`;

export function platformSlugKey(slug: string): string {
  return slug.trim().toLowerCase();
}

/** Public URL of the icon shipped for `slug`, or null when none ships. */
export function shippedPlatformIconUrl(slug: string): string | null {
  const file = shippedIcons.get(platformSlugKey(slug));
  return file ? `${PLATFORM_ICON_DIR}/${file}` : null;
}

// RomKing: per-folder icons. Keyed by folder (fs_slug), so two folders
// mapped to one system with `system.versions` (n64 + n64-underground)
// can each show their own icon while sharing emulation and metadata.
const customIcons = reactive(new Map<string, string>());
const versionFolders = reactive(new Set<string>());

/** Remember the icons admins uploaded, from the full platform list. */
export function setCustomPlatformIcons(
  platforms: readonly {
    fs_slug: string;
    custom_icon_url?: string | null;
  }[],
): void {
  customIcons.clear();
  for (const p of platforms) {
    if (p.fs_slug && p.custom_icon_url) {
      customIcons.set(platformSlugKey(p.fs_slug), p.custom_icon_url);
    }
  }
}

/** Remember which folders are versions of another system. */
export function setVersionFolders(
  versions: Record<string, string> | null | undefined,
): void {
  versionFolders.clear();
  for (const fsSlug of Object.keys(versions ?? {})) {
    versionFolders.add(platformSlugKey(fsSlug));
  }
}

/**
 * Icon URL for a platform: the folder's uploaded icon, then (for a
 * `versions` folder) the icon shipped for the folder itself, then `slug`,
 * then `fsSlug`, then the default.
 */
export function platformIconUrl(
  slug?: string | null,
  fsSlug?: string | null,
): string {
  if (fsSlug) {
    const key = platformSlugKey(fsSlug);
    const custom = customIcons.get(key);
    if (custom) return custom;
    if (versionFolders.has(key) && (!slug || platformSlugKey(slug) !== key)) {
      const own = shippedPlatformIconUrl(key);
      if (own) return own;
    }
  }
  return (
    (slug && shippedPlatformIconUrl(slug)) ||
    (fsSlug && shippedPlatformIconUrl(fsSlug)) ||
    DEFAULT_PLATFORM_ICON
  );
}
