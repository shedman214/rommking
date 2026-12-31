// rommking: RomKing's own release notes, shown after an update.
//
// The notes live in public/rommking-releases.json (newest first) so a tab that
// is still running an old build can fetch the notes of the new one. A new
// deploy is spotted by comparing the entry script named in a fresh index.html
// with the one this tab loaded: the hashed file name changes with every build,
// so no version number is needed.

export type RomkingReleaseImage = { src: string; alt: string };
// `to` is an in-app path such as "/guide#cheat-vault".
export type RomkingReleaseLink = { label: string; to: string };

export type RomkingRelease = {
  id: string;
  date: string;
  title: string;
  emoji?: string;
  new?: string[];
  changed?: string[];
  fixed?: string[];
  images?: RomkingReleaseImage[];
  links?: RomkingReleaseLink[];
};

export const RELEASES_URL = "/rommking-releases.json";
// Most releases a user is shown at once after a long absence.
export const MAX_UNSEEN = 5;

function isStringPairList(value: unknown, a: string, b: string): boolean {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.every(
        (item) =>
          !!item &&
          typeof item === "object" &&
          typeof (item as Record<string, unknown>)[a] === "string" &&
          typeof (item as Record<string, unknown>)[b] === "string",
      ))
  );
}

// Only same-site paths: notes never link or load images off the server.
function isLocalPath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//");
}

function isRelease(value: unknown): value is RomkingRelease {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  const lists = ["new", "changed", "fixed"].every(
    (key) =>
      r[key] === undefined ||
      (Array.isArray(r[key]) &&
        (r[key] as unknown[]).every((line) => typeof line === "string")),
  );
  return (
    typeof r.id === "string" &&
    typeof r.date === "string" &&
    typeof r.title === "string" &&
    (r.emoji === undefined || typeof r.emoji === "string") &&
    lists &&
    isStringPairList(r.images, "src", "alt") &&
    isStringPairList(r.links, "label", "to") &&
    ((r.images as RomkingReleaseImage[] | undefined) ?? []).every((i) =>
      isLocalPath(i.src),
    ) &&
    ((r.links as RomkingReleaseLink[] | undefined) ?? []).every((l) =>
      isLocalPath(l.to),
    )
  );
}

/** Parse the notes file, dropping anything malformed. */
export function parseReleases(data: unknown): RomkingRelease[] {
  return Array.isArray(data) ? data.filter(isRelease) : [];
}

export async function fetchReleases(): Promise<RomkingRelease[]> {
  const res = await fetch(RELEASES_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`release notes ${res.status}`);
  return parseReleases(await res.json());
}

/**
 * Releases newer than the one the user last acknowledged, newest first.
 * A user who never acknowledged one (or whose id is no longer listed) gets
 * just the latest, so nobody is greeted with the whole history.
 */
export function unseenReleases(
  releases: RomkingRelease[],
  lastSeen: string,
): RomkingRelease[] {
  if (!releases.length || releases[0]!.id === lastSeen) return [];
  const seenAt = lastSeen ? releases.findIndex((r) => r.id === lastSeen) : -1;
  if (seenAt < 0) return releases.slice(0, 1);
  return releases.slice(0, Math.min(seenAt, MAX_UNSEEN));
}

/** Path of the module entry script named in an index.html, if any. */
export function entryScriptPath(html: string): string | null {
  const tags = html.match(/<script\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    if (!/type=["']?module/i.test(tag)) continue;
    const src = tag.match(/src=["']([^"']+)["']/i)?.[1];
    if (src) return new URL(src, "http://x").pathname;
  }
  return null;
}

/** Entry script this tab is running, or null (dev server, tests). */
export function loadedEntryScriptPath(): string | null {
  const el = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src]',
  );
  return el ? new URL(el.src, location.href).pathname : null;
}

/** True when the server now serves a different build than this tab runs. */
export async function serverHasNewBuild(): Promise<boolean> {
  const loaded = loadedEntryScriptPath();
  if (!loaded || !loaded.includes("/assets/")) return false;
  const res = await fetch("/", { cache: "no-store" });
  if (!res.ok) return false;
  const served = entryScriptPath(await res.text());
  return !!served && served !== loaded;
}
