export const CHEAT_PROVIDERS = [
  { name: "IGN", host: "ign.com" },
  { name: "GameFAQs", host: "gamefaqs.gamespot.com" },
  { name: "GameHacking.org", host: "gamehacking.org" },
  { name: "SuperCheats", host: "supercheats.com" },
  { name: "Libretro", host: "github.com" },
  { name: "GameShark", host: "gameshark.com" },
  { name: "CheatCC", host: "cheatcc.com" },
  { name: "Neoseeker", host: "neoseeker.com" },
] as const;

// rommking: sites RomKing's server may read one page of (their robots.txt
// allows it). Keep in step with PAGE_SITES in backend/handler/cheat_sources.py.
export const DIRECT_IMPORT_HOSTS = ["gamehacking.org", "cheatcc.com"] as const;

// A page read by the server can list more codes than a paste; the user
// still saves at most MAX_CHEAT_IMPORT at a time.
export const MAX_DIRECT_IMPORT = 500;

/** The host of a link RomKing can import directly, without copy and paste. */
export function directImportHost(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return (DIRECT_IMPORT_HOSTS as readonly string[]).includes(host)
      ? host
      : null;
  } catch {
    return null;
  }
}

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
// A libretro file can hold hundreds of codes; the list shows them all and
// the user ticks the ones to save (still MAX_CHEAT_IMPORT per save).
export const LIBRETRO_LIMITS = {
  maxBytes: 512 * 1024,
  maxCount: 500,
  format: "libretro",
};

export function parseCheatFile(
  name: string,
  content: string,
  limits: { maxBytes?: number; maxCount?: number; format?: string } = {},
): ImportedCheat[] {
  const maxBytes = limits.maxBytes ?? MAX_CHEAT_FILE_BYTES;
  const maxCount = limits.maxCount ?? MAX_CHEAT_IMPORT;
  if (new TextEncoder().encode(content).byteLength > maxBytes)
    throw new Error("size");
  const results: ImportedCheat[] = [];
  const seen = new Set<string>();
  function add(title: string, code: string, format: string) {
    title = title.trim();
    code = code.trim();
    if (!title || title.length > 120 || !code || code.length > 4096)
      throw new Error("entry");
    if (seen.has(code)) return;
    if (results.length >= maxCount) throw new Error("count");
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
        add(
          record.desc.slice(0, 120),
          record.code,
          limits.format ?? "RetroArch",
        );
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

// rommking: cheats pasted from a cheat site. Sites such as GameFAQs refuse
// server requests, so the user copies the cheat page in their browser and
// pastes it here. The clipboard's HTML keeps the tables (Effect | Code);
// plain text keeps them as tab-separated rows. Only text is read: the pasted
// HTML is parsed in an inert document and never rendered or stored.
// A whole copied page (Ctrl+A) is larger than a selected table.
export const MAX_CHEAT_PASTE_BYTES = 4 * 1024 * 1024;
const CODE_HEADER = /\b(codes?|passwords?|passcodes?)\b/i;
const TITLE_HEADER = /effect|description|unlock|reward|item|cheat|name|result/i;

function clean(value: string): string {
  return value
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function cellText(cell: Element): string {
  const copy = cell.cloneNode(true) as Element;
  copy.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  copy.querySelectorAll("p, div, li").forEach((block) => block.append("\n"));
  return clean(copy.textContent ?? "");
}

function columns(header: string[]): { code: number; title: number } | null {
  const code = header.findIndex((cell) => CODE_HEADER.test(cell));
  if (code < 0 || header.length < 2) return null;
  const named = header.findIndex(
    (cell, index) => index !== code && TITLE_HEADER.test(cell),
  );
  const title = named >= 0 ? named : header.findIndex((_, i) => i !== code);
  return { code, title };
}

/** Which provider the pasted page came from, by the links it carries. */
export function pastedSource(html: string): string | null {
  const lower = html.toLowerCase();
  if (lower.includes("gamefaqs")) return "GameFAQs";
  const provider = CHEAT_PROVIDERS.find(
    (p) => p.host !== "github.com" && lower.includes(p.host),
  );
  return provider?.name ?? null;
}

// GameFAQs lists many cheats as a title with a platform tag, a description
// and a "Contributed By" line, not as a table.
const CONTRIBUTED = /^contributed by\b\s*:?\s*(.*)$/i;
const VOTES = /^[\s\d\u2191\u2193+-]*$/;
const PLATFORM_TAGS = new Set(
  "GEN SMS GG SCD 32X SAT DC NES SNES N64 GC WII WIIU NS SWITCH GB GBC GBA DS 3DS PSP VITA PS PS1 PS2 PS3 PS4 PS5 XBOX X360 XONE XBSX PC MAC LIN IOS AND MOB ARC ATARI LYNX TG16 NEO".split(
    " ",
  ),
);
const SECTION_TITLES =
  /^(codes|cheats|secrets|unlockables|easter eggs|glitches|hints|tips|achievements|trophies)$/i;

type RawEntry = { title: string; code: string; tag: string; by: string };

function contributor(line: string): string {
  const match = CONTRIBUTED.exec(line.trim());
  return (match?.[1] ?? "").replace(/[\s\d\u2191\u2193]+$/, "").trim();
}

function splitTag(title: string): { title: string; tag: string } {
  const match = /^(.*\S)\s+([A-Za-z0-9]{2,6})$/.exec(title.trim());
  if (match?.[1] && match[2] && PLATFORM_TAGS.has(match[2].toUpperCase()))
    return { title: match[1], tag: match[2].toUpperCase() };
  return { title: title.trim(), tag: "" };
}

function isHeading(el: Element): boolean {
  return /^H[1-6]$/.test(el.tagName);
}

// GameHacking.org lists each code as a checkbox row: the label is the
// title, then the device (Game Genie, Action Replay...) and the code in <pre>.
function gameHackingFromDom(doc: Document): RawEntry[] {
  const found: RawEntry[] = [];
  for (const box of Array.from(
    doc.querySelectorAll<HTMLInputElement>('input[name="codID[]"]'),
  )) {
    const row = box.closest(".row");
    const label = box.labels?.[0] ?? box.closest("label");
    const code = row?.querySelector("pre");
    if (!row || !label || !code) continue;
    found.push({
      title: clean(label.textContent ?? ""),
      code: cellText(code),
      tag: clean(row.querySelector(".col-sm-3")?.textContent ?? ""),
      // No credit line: these codes are copied straight into an emulator.
      by: "",
    });
  }
  return found;
}

function contributedFromDom(doc: Document): RawEntry[] {
  const found: RawEntry[] = [];
  const marks = Array.from(doc.body.querySelectorAll("*")).filter(
    (el) =>
      CONTRIBUTED.test(cellText(el)) &&
      !Array.from(el.children).some((child) =>
        CONTRIBUTED.test(cellText(child)),
      ),
  );
  for (const mark of marks) {
    let anchor: Element = mark;
    while (anchor.parentElement && !anchor.previousElementSibling)
      anchor = anchor.parentElement;
    let sibling = anchor.previousElementSibling;
    let heading: Element | null = null;
    const parts: string[] = [];
    while (sibling && !CONTRIBUTED.test(cellText(sibling))) {
      if (isHeading(sibling)) {
        heading = sibling;
        break;
      }
      const first = sibling.firstElementChild;
      if (first && isHeading(first)) {
        // A wrapper holding the title and its description.
        heading = first;
        parts.unshift(
          ...Array.from(sibling.children)
            .slice(1)
            .map((child) => cellText(child)),
        );
        break;
      }
      parts.unshift(cellText(sibling));
      sibling = sibling.previousElementSibling;
    }
    if (!heading && parts.length < 2) continue;
    let title = heading ? cellText(heading) : (parts.shift() ?? "");
    let tag: string;
    const last = heading?.lastElementChild;
    const lastText = last ? cellText(last) : "";
    if (last && PLATFORM_TAGS.has(lastText.toUpperCase())) {
      tag = lastText.toUpperCase();
      title = title.slice(0, title.lastIndexOf(lastText)).trim();
    } else {
      ({ title, tag } = splitTag(title));
    }
    found.push({
      title,
      tag,
      code: parts.filter(Boolean).join("\n"),
      by: contributor(cellText(mark)),
    });
  }
  return found;
}

function contributedFromText(text: string): RawEntry[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line && !VOTES.test(line));
  const found: RawEntry[] = [];
  let start = 0;
  lines.forEach((line, index) => {
    if (!CONTRIBUTED.test(line)) return;
    const chunk = lines.slice(start, index);
    const first = start === 0;
    start = index + 1;
    let at = -1;
    for (let i = chunk.length - 1; i >= 0; i--) {
      const here = chunk[i] ?? "";
      const next = chunk[i + 1] ?? "";
      if (
        (splitTag(here).tag || PLATFORM_TAGS.has(next.toUpperCase())) &&
        here.length <= 120 &&
        i < chunk.length - 1
      ) {
        at = i;
        break;
      }
    }
    if (at < 0) {
      if (first) at = chunk.length - 2;
      else at = chunk[0] && SECTION_TITLES.test(chunk[0]) ? 1 : 0;
    }
    if (at < 0 || at >= chunk.length - 1) return;
    const split = splitTag(chunk[at] ?? "");
    const title = split.title;
    let tag = split.tag;
    let body = chunk.slice(at + 1);
    if (!tag && body[0] && PLATFORM_TAGS.has(body[0].toUpperCase())) {
      tag = body[0].toUpperCase();
      body = body.slice(1);
    }
    found.push({ title, tag, code: body.join("\n"), by: contributor(line) });
  });
  return found;
}

export function parseCheatPaste(
  html: string,
  text: string,
  format: string,
  maxCount: number = MAX_CHEAT_IMPORT,
): ImportedCheat[] {
  const size = new TextEncoder().encode(html + text).byteLength;
  if (size > MAX_CHEAT_PASTE_BYTES) throw new Error("size");
  const results: ImportedCheat[] = [];
  const seen = new Set<string>();
  function add(title: string, code: string, entryFormat = format, credit = "") {
    title = clean(title).replace(/\n/g, " ").slice(0, 120).trim();
    code = clean(code);
    // The credit stays after a blank line, which clean() would remove.
    if (code && credit) code += `\n\n${credit}`;
    if (!title || !code || code.length > 4096 || seen.has(code)) return;
    if (results.length >= maxCount) return;
    seen.add(code);
    results.push({ title, code, format: entryFormat.slice(0, 80) });
  }
  function addEntries(entries: RawEntry[]) {
    for (const entry of entries) {
      add(
        entry.title,
        entry.code,
        entry.tag ? `${format} ${entry.tag}` : format,
        entry.by ? `Contributed by ${entry.by}` : "",
      );
    }
  }
  let doc: Document | null = null;

  if (html.trim()) {
    doc = new DOMParser().parseFromString(html, "text/html");
    for (const table of Array.from(doc.querySelectorAll("table"))) {
      const rows = Array.from(table.querySelectorAll("tr"));
      const [head, ...body] = rows;
      if (!head) continue;
      const cols = columns(
        Array.from(head.children).map((cell) => cellText(cell)),
      );
      if (!cols) continue;
      for (const row of body) {
        const cells = Array.from(row.children);
        const code = cells[cols.code];
        const title = cells[cols.title];
        if (code && title) add(cellText(title), cellText(code));
      }
    }
  }
  if (!results.length && doc) addEntries(gameHackingFromDom(doc));
  if (!results.length && doc) addEntries(contributedFromDom(doc));
  if (!results.length) {
    let cols: { code: number; title: number } | null = null;
    for (const line of text.split(/\r?\n/)) {
      const cells = line.split("\t").map((cell) => cell.trim());
      if (cells.length < 2) {
        cols = null;
        continue;
      }
      const header = columns(cells);
      if (header && !cols) {
        cols = header;
        continue;
      }
      if (cols) add(cells[cols.title] ?? "", cells[cols.code] ?? "");
    }
  }
  if (!results.length) addEntries(contributedFromText(text));
  if (!results.length) throw new Error("empty");
  return results;
}

const HEX_ADDRESS = /^[0-9A-F?]{8}$/i;
const HEX_VALUE = /^[0-9A-F?]{4}$/i;

/**
 * rommking: libretro's cheat files join every part of a cheat with "+", so a
 * GameShark code reads "800615D0+0200+800344E0+1D80". Show it the way the code
 * is printed, one "address value" pair (or one code) per line. The saved text
 * is unchanged, so copying still gives what RetroArch reads.
 */
export function readableCode(code: string): string {
  if (!code.includes("+") || /\s/.test(code)) return code;
  const parts = code.split("+").filter(Boolean);
  const paired =
    parts.length % 2 === 0 &&
    parts.every((part, i) =>
      i % 2 ? HEX_VALUE.test(part) : HEX_ADDRESS.test(part),
    );
  if (!paired) return parts.join("\n");
  const lines: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    lines.push(`${parts[i]} ${parts[i + 1]}`);
  }
  return lines.join("\n");
}
