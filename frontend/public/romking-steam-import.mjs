// Local, Windows-only importer. It never contacts Steam or RomKing.
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import console from "node:console";
import {
  closeSync,
  constants,
  copyFileSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, resolve, win32 } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { crc32 } from "node:zlib";

const AUTOPLAY = "--autoplay-policy=no-user-gesture-required ";
const APP_ARGUMENT = "--app=";

function playerUrlFromLaunchOptions(argument) {
  if (typeof argument !== "string") return null;
  const prefix = argument.startsWith(AUTOPLAY)
    ? AUTOPLAY + APP_ARGUMENT
    : APP_ARGUMENT;
  return argument.startsWith(prefix) ? argument.slice(prefix.length) : null;
}

const MAX_FILE = 32 * 1024 * 1024;
const EMPTY = Buffer.from([0, ...Buffer.from("shortcuts"), 0, 8, 8]);

function text(value, label, limit) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > limit ||
    [...value].some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  ) {
    throw new Error("Invalid " + label);
  }
  return value.trim();
}

export function validateManifest(value) {
  // SRM export is the primary flow. Only its title and RomKing URL are used;
  // the fallback independently chooses a local browser.
  if (Array.isArray(value)) {
    if (!value.length || value.length > 1000)
      throw new Error("Invalid SRM manifest");
    return value.map((entry) => {
      const title = text(entry?.title, "shortcut title", 430);
      const argument = text(
        entry?.launchOptions,
        "launch options",
        2048 + AUTOPLAY.length + APP_ARGUMENT.length,
      );
      const url = playerUrlFromLaunchOptions(argument);
      if (entry.appendArgsToExecutable !== false || url === null) {
        throw new Error("Only RomKing SRM Manual entries are supported");
      }
      const [game] = validateManifest({
        version: 1,
        games: [
          { name: "RomKing", platform: "RomKing", url },
        ],
      });
      return { ...game, displayName: title };
    });
  }
  if (
    value?.version !== 1 ||
    !Array.isArray(value.games) ||
    value.games.length < 1 ||
    value.games.length > 1000
  ) {
    throw new Error("Expected a version 1 RomKing shortcut manifest");
  }
  return value.games.map((game) => {
    const url = new URL(text(game?.url, "game URL", 2048));
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      (url.search &&
        (url.search !== "?steam=1" || !url.pathname.endsWith("/ejs"))) ||
      url.hash ||
      !/^\/rom\/[1-9]\d*\/(?:ejs|jsdos|pico8|easyrpg|parchment|ruffle|stream)$/.test(
        url.pathname,
      )
    ) {
      throw new Error("Only RomKing player URLs are supported");
    }
    return {
      name: text(game.name, "game name", 300),
      platform: text(game.platform, "platform", 100),
      url: url.href,
    };
  });
}

// Read just enough binary KeyValues to append an entry without rewriting
// any existing shortcut, even when it contains unfamiliar field names.
export function readShortcuts(buffer) {
  if (buffer.length > MAX_FILE) throw new Error("Shortcut file too large");
  let offset = 0;
  let count = 0;

  function byte() {
    if (offset >= buffer.length) throw new Error("Truncated shortcut file");
    return buffer[offset++];
  }
  function string() {
    const end = buffer.indexOf(0, offset);
    if (end < 0) throw new Error("Unterminated shortcut string");
    const value = buffer.toString("utf8", offset, end);
    offset = end + 1;
    return value;
  }
  function object(depth) {
    if (depth > 16) throw new Error("Shortcut file nesting too deep");
    const fields = new Map();
    while (true) {
      const type = byte();
      if (type === 8) return fields;
      if (++count > 200000) throw new Error("Too many shortcut fields");
      const key = string().toLowerCase();
      if (fields.has(key)) throw new Error("Duplicate shortcut field");
      let value;
      if (type === 0) value = object(depth + 1);
      else if (type === 1) value = string();
      else if ([2, 3, 4, 6, 7].includes(type)) {
        const size = type === 7 ? 8 : 4;
        if (offset + size > buffer.length) {
          throw new Error("Truncated shortcut value");
        }
        value = buffer.readUInt32LE(offset);
        offset += size;
      } else {
        throw new Error("Unsupported shortcut field type: " + type);
      }
      fields.set(key, value);
    }
  }

  if (byte() !== 0 || string().toLowerCase() !== "shortcuts") {
    throw new Error("Not a Steam shortcuts file");
  }
  const entries = object(0);
  const insertAt = offset - 1;
  if (byte() !== 8 || offset !== buffer.length) {
    throw new Error("Unexpected trailing shortcut data");
  }
  for (const [key, fields] of entries) {
    if (
      !/^\d+$/.test(key) ||
      !Number.isSafeInteger(Number(key)) ||
      !(fields instanceof Map)
    ) {
      throw new Error("Unexpected Steam shortcut entry");
    }
  }
  return { entries, insertAt };
}

const cstring = (value) => Buffer.from(value + "\0", "utf8");
const mapField = (key, fields) =>
  Buffer.concat([Buffer.from([0]), cstring(key), ...fields, Buffer.from([8])]);
const stringField = (key, value) =>
  Buffer.concat([Buffer.from([1]), cstring(key), cstring(value)]);
function intField(key, value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value >>> 0);
  return Buffer.concat([Buffer.from([2]), cstring(key), bytes]);
}

function shortcut(index, game, quotedExe, id, name) {
  return mapField(String(index), [
    intField("appid", id),
    stringField("AppName", name),
    stringField("Exe", quotedExe),
    stringField("StartDir", '"' + win32.dirname(quotedExe.slice(1, -1)) + '"'),
    stringField("icon", ""),
    stringField("ShortcutPath", ""),
    stringField("LaunchOptions", AUTOPLAY + APP_ARGUMENT + game.url),
    intField("IsHidden", 0),
    intField("AllowDesktopConfig", 1),
    intField("AllowOverlay", 1),
    intField("OpenVR", 0),
    intField("Devkit", 0),
    stringField("DevkitGameID", ""),
    intField("DevkitOverrideAppID", 0),
    intField("LastPlayTime", 0),
    stringField("FlatpakAppID", ""),
    mapField("tags", [
      stringField("0", "RomKing"),
      ...(game.platform === "RomKing" ? [] : [stringField("1", game.platform)]),
    ]),
  ]);
}

export function appendShortcuts(existing, manifest, browser) {
  const games = validateManifest(manifest);
  if (
    !win32.isAbsolute(browser) ||
    browser.includes('"') ||
    browser.includes("\0") ||
    !["msedge.exe", "chrome.exe"].includes(
      win32.basename(browser).toLowerCase(),
    )
  ) {
    throw new Error("Choose an absolute path to Edge or Chrome");
  }

  const buffer = existing ?? EMPTY;
  const { entries, insertAt } = readShortcuts(buffer);
  const options = new Set();
  const ids = new Set();
  let index = -1;
  for (const [key, fields] of entries) {
    index = Math.max(index, Number(key));
    options.add(playerUrlFromLaunchOptions(fields.get("launchoptions")));
    ids.add(fields.get("appid"));
  }

  const quotedExe = '"' + browser + '"';
  const additions = [];
  const added = [];
  const skipped = [];
  for (const game of games) {
    if (options.has(game.url)) {
      skipped.push(game);
      continue;
    }
    let name = game.displayName ?? game.name + " (" + game.platform + ")";
    const appId = () =>
      (crc32(Buffer.from(quotedExe + name)) | 0x80000000) >>> 0;
    let id = appId();
    if (ids.has(id)) {
      name += " [" + new URL(game.url).pathname.split("/")[2] + "]";
      id = appId();
      if (ids.has(id)) throw new Error("Steam shortcut ID collision: " + name);
    }
    if (!Number.isSafeInteger(++index))
      throw new Error("Shortcut index overflow");
    additions.push(shortcut(index, game, quotedExe, id, name));
    options.add(game.url);
    ids.add(id);
    added.push(game);
  }
  return {
    added,
    skipped,
    buffer: Buffer.concat([
      buffer.subarray(0, insertAt),
      ...additions,
      buffer.subarray(insertAt),
    ]),
  };
}

function readLimited(path, limit) {
  if (!statSync(path).isFile() || statSync(path).size > limit) {
    throw new Error("Not a supported file: " + path);
  }
  return readFileSync(path);
}

function steamClosed() {
  const processes = execFileSync(
    join(process.env.SystemRoot ?? "C:/Windows", "System32", "tasklist.exe"),
    ["/FO", "CSV", "/NH"],
    { encoding: "utf8", windowsHide: true },
  );
  return !/^"(?:steam|steamwebhelper)\.exe",/im.test(processes);
}

function existingShortcuts(path) {
  return existsSync(path) ? readLimited(path, MAX_FILE) : null;
}

export function writeShortcuts(path, original, replacement, checkClosed) {
  if (!checkClosed()) throw new Error("Exit Steam completely before importing");
  const unchanged = () => {
    const current = existingShortcuts(path);
    return original === null ? current === null : current?.equals(original);
  };
  if (!unchanged()) throw new Error("Shortcut file changed; retry the preview");
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, "-");
  const backup = original ? path + ".romking-backup-" + stamp : null;
  if (backup) {
    copyFileSync(path, backup, constants.COPYFILE_EXCL);
    if (!readFileSync(backup).equals(original)) {
      throw new Error("Shortcut file changed while backing up; no import made");
    }
  }
  const temp = path + ".romking-" + process.pid + ".tmp";
  const handle = openSync(temp, "wx");
  try {
    try {
      writeFileSync(handle, replacement);
      fsyncSync(handle);
    } finally {
      closeSync(handle);
    }
    if (!checkClosed() || !unchanged()) {
      throw new Error("Steam or its shortcut file changed; no import made");
    }
    renameSync(temp, path);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
  return backup;
}

function defaultBrowser() {
  const prefixes = [
    process.env["ProgramFiles(x86)"],
    process.env.ProgramFiles,
    process.env.LOCALAPPDATA,
  ].filter(Boolean);
  for (const prefix of prefixes) {
    for (const relative of [
      "Microsoft/Edge/Application/msedge.exe",
      "Google/Chrome/Application/chrome.exe",
    ]) {
      const candidate = join(prefix, relative);
      if (existsSync(candidate)) return candidate;
    }
  }
  throw new Error("Pass --browser with the path to Edge or Chrome");
}

function parseArgs(args) {
  const manifest = args.shift();
  if (!manifest || manifest.startsWith("--")) {
    throw new Error(
      "Usage: node romking-steam-import.mjs MANIFEST.json [--account ID] [--steam-root PATH] [--browser EXE] [--apply]",
    );
  }
  const options = { manifest, apply: false };
  while (args.length) {
    const flag = args.shift();
    if (flag === "--apply") options.apply = true;
    else {
      const key = new Map([
        ["--account", "account"],
        ["--steam-root", "root"],
        ["--browser", "browser"],
      ]).get(flag);
      const value = args.shift();
      if (!key || !value || value.startsWith("--"))
        throw new Error("Invalid option: " + flag);
      options[key] = value;
    }
  }
  return options;
}

function main(args) {
  if (process.platform !== "win32")
    throw new Error("This importer currently supports Windows");
  const options = parseArgs(args);
  const root =
    options.root ??
    join(process.env["ProgramFiles(x86)"] ?? "C:/Program Files (x86)", "Steam");
  const userRoot = join(root, "userdata");
  const accounts = readdirSync(userRoot, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        /^[1-9]\d*$/.test(entry.name) &&
        existsSync(join(userRoot, entry.name, "config")),
    )
    .map((entry) => entry.name);
  const account =
    options.account ?? (accounts.length === 1 ? accounts[0] : null);
  if (!account || !accounts.includes(account)) {
    throw new Error("Choose --account from: " + accounts.join(", "));
  }
  const browser = options.browser ?? defaultBrowser();
  if (!isAbsolute(browser) || !statSync(browser).isFile())
    throw new Error("Browser executable not found");
  const target = join(userRoot, account, "config", "shortcuts.vdf");
  const manifest = JSON.parse(
    readLimited(options.manifest, 1024 * 1024).toString("utf8"),
  );
  const original = existingShortcuts(target);
  const plan = appendShortcuts(original, manifest, browser);
  console.log("Steam account:", account, "\nShortcut file:", target);
  for (const game of plan.added)
    console.log("ADD", game.displayName ?? game.name, game.url);
  for (const game of plan.skipped)
    console.log("SKIP", game.displayName ?? game.name, game.url);
  if (!plan.added.length) return;
  if (!options.apply) {
    console.log(
      "Preview only. Exit Steam, then rerun with --apply to write these shortcuts.",
    );
    return;
  }
  const backup = writeShortcuts(target, original, plan.buffer, steamClosed);
  console.log(
    "Imported",
    plan.added.length,
    "shortcut(s). Backup:",
    backup ?? "no previous file",
  );
  console.log("Reopen Steam to see the RomKing games.");
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
