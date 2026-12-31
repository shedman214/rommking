export const CHEAT_PROVIDERS = [
  { name: "IGN", host: "ign.com" },
  { name: "GameFAQs", host: "gamefaqs.gamespot.com" },
  { name: "GameHacking.org", host: "gamehacking.org" },
  { name: "SuperCheats", host: "supercheats.com" },
  { name: "Libretro", host: "github.com" },
  { name: "GameShark", host: "gameshark.com" },
] as const;

export function providerSearch(
  host: string,
  game: string,
  platform: string,
  region: string,
) {
  const site =
    host === "github.com" ? "github.com/libretro/libretro-database" : host;
  const q = [game, platform, region, "cheats", "site:" + site]
    .filter(Boolean)
    .join(" ");
  return (
    "https://www.google.com/search?" + new URLSearchParams({ q }).toString()
  );
}

export function sourceLink(value: string): string | null {
  if (value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    const host = url.hostname.replace(/^www\./, "");
    if (!CHEAT_PROVIDERS.some((provider) => provider.host === host))
      return null;
    if (
      host === "github.com" &&
      !/^\/libretro\/libretro-database(?:\/|$)/.test(url.pathname)
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

export type ImportedCheat = {
  title: string;
  code: string;
  format: string;
};

export const MAX_CHEAT_FILE_BYTES = 128 * 1024;
export const MAX_CHEAT_IMPORT = 50;

export function parseCheatFile(name: string, content: string): ImportedCheat[] {
  if (new TextEncoder().encode(content).byteLength > MAX_CHEAT_FILE_BYTES)
    throw new Error("size");
  const results: ImportedCheat[] = [];
  const seen = new Set<string>();
  function add(title: string, code: string, format: string) {
    title = title.trim();
    code = code.trim();
    if (!title || title.length > 120 || !code || code.length > 4096)
      throw new Error("entry");
    if (seen.has(code)) return;
    if (results.length >= MAX_CHEAT_IMPORT) throw new Error("count");
    seen.add(code);
    results.push({ title, code, format });
  }

  if (/\.cht$/i.test(name)) {
    const records = new Map<string, { desc?: string; code?: string }>();
    for (const line of content.split(/\r?\n/)) {
      const match = /^cheat(\d+)_(desc|code)\s*=\s*"([^"]*)"\s*$/.exec(
        line.trim(),
      );
      if (!match) continue;
      const [, index, field, value] = match;
      if (!index || value === undefined) continue;
      const record = records.get(index) ?? {};
      if (field === "desc") record.desc = value;
      else record.code = value;
      records.set(index, record);
    }
    for (const record of records.values()) {
      if (record.desc && record.code)
        add(record.desc, record.code, "RetroArch");
    }
  } else if (/\.pnach$/i.test(name)) {
    let title = "";
    let codes: string[] = [];
    function flush() {
      if (codes.length)
        add(title || name.slice(0, 120), codes.join("\n"), "PCSX2");
      codes = [];
    }
    for (const line of content.split(/\r?\n/)) {
      const value = line.trim();
      if (value.startsWith("//")) {
        flush();
        title = value.slice(2).trim();
      } else if (
        /^patch=[01],(?:EE|IOP),[0-9a-f]+,\w+,[0-9a-f]+$/i.test(value)
      ) {
        codes.push(value);
      }
    }
    flush();
  } else {
    throw new Error("format");
  }
  if (!results.length) throw new Error("empty");
  return results;
}
