import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  appendShortcuts,
  readShortcuts,
  validateManifest,
  writeShortcuts,
} from "../frontend/public/romking-steam-import.mjs";

const autoplay = "--autoplay-policy=no-user-gesture-required ";
const browser = "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe";
const game = {
  name: "Example Game",
  platform: "Game Boy",
  url: "https://romking.example/rom/12/ejs",
};
const manifest = (...games) => ({ version: 1, games });

test("writes valid shortcuts with the RomKing and platform tags", () => {
  const result = appendShortcuts(null, manifest(game), browser);
  assert.equal(result.added.length, 1);
  const { entries } = readShortcuts(result.buffer);
  const entry = entries.get("0");
  assert.equal(entry.get("appname"), "Example Game (Game Boy)");
  assert.equal(entry.get("exe"), '"' + browser + '"');
  assert.equal(entry.get("launchoptions"), autoplay + "--app=" + game.url);
  assert.ok(entry.get("appid") >= 0x80000000);
  assert.deepEqual([...entry.get("tags").values()], ["RomKing", "Game Boy"]);
});

test("appends without rewriting existing bytes and prevents duplicates", () => {
  const first = appendShortcuts(null, manifest(game), browser);
  const previous = readShortcuts(first.buffer);
  const secondGame = { ...game, url: "https://romking.example/rom/13/ejs" };
  const second = appendShortcuts(
    first.buffer,
    manifest(game, secondGame),
    browser,
  );
  assert.equal(second.added.length, 1);
  assert.equal(second.skipped.length, 1);
  assert.ok(
    second.buffer
      .subarray(0, previous.insertAt)
      .equals(first.buffer.subarray(0, previous.insertAt)),
  );
  assert.equal(readShortcuts(second.buffer).entries.size, 2);
  const again = appendShortcuts(
    second.buffer,
    manifest(secondGame, game),
    browser,
  );
  assert.equal(again.added.length, 0);
  assert.ok(again.buffer.equals(second.buffer));
});

test("rejects invalid URLs, control characters and malformed manifests", () => {
  for (const url of [
    "steam://run/123",
    "https://romking.example/rom/1/ejs?token=secret",
    "https://user:pass@romking.example/rom/1/ejs",
    "https://romking.example/api/roms/1/content",
    "https://romking.example/rom/1/ejs#token",
    "https://romking.example/rom/0/ejs",
  ]) {
    assert.throws(() => validateManifest(manifest({ ...game, url })));
  }
  assert.throws(() =>
    validateManifest(manifest({ ...game, name: "bad\0name" })),
  );
  assert.throws(() => validateManifest({ version: 2, games: [game] }));
  assert.throws(() => appendShortcuts(null, manifest(game), "C:\\bad.exe"));
});

test("rejects corrupt existing data instead of overwriting it", () => {
  const good = appendShortcuts(null, manifest(game), browser).buffer;
  assert.throws(() =>
    appendShortcuts(good.subarray(0, -1), manifest(game), browser),
  );
  assert.throws(() =>
    appendShortcuts(Buffer.from("not VDF"), manifest(game), browser),
  );
  assert.throws(() =>
    appendShortcuts(
      Buffer.concat([good, Buffer.from([0])]),
      manifest(game),
      browser,
    ),
  );
});

test("backs up and replaces only an unchanged closed Steam file", () => {
  const folder = mkdtempSync(join(tmpdir(), "romking-steam-test-"));
  try {
    const path = join(folder, "shortcuts.vdf");
    const original = appendShortcuts(null, manifest(game), browser).buffer;
    const replacement = appendShortcuts(
      original,
      manifest({
        ...game,
        name: "Second",
        url: "https://romking.example/rom/14/ejs",
      }),
      browser,
    ).buffer;
    writeFileSync(path, original);
    assert.throws(
      () => writeShortcuts(path, original, replacement, () => false),
      /Exit Steam/,
    );
    assert.ok(readFileSync(path).equals(original));
    assert.throws(
      () => writeShortcuts(path, Buffer.from("stale"), replacement, () => true),
      /changed/,
    );
    assert.ok(readFileSync(path).equals(original));

    const backup = writeShortcuts(path, original, replacement, () => true);
    assert.ok(existsSync(backup));
    assert.ok(readFileSync(backup).equals(original));
    assert.ok(readFileSync(path).equals(replacement));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("fallback accepts SRM Manual arrays but ignores their executable target", () => {
  const entry = {
    title: "Example Game (Game Boy)",
    target: "C:\\not-used.exe",
    startIn: "C:\\not-used",
    launchOptions: "--app=" + game.url,
    appendArgsToExecutable: false,
  };
  const result = appendShortcuts(null, [entry], browser);
  const shortcut = readShortcuts(result.buffer).entries.get("0");
  assert.equal(shortcut.get("appname"), entry.title);
  assert.equal(shortcut.get("exe"), '"' + browser + '"');
  assert.equal(shortcut.get("launchoptions"), autoplay + entry.launchOptions);
  assert.throws(() =>
    validateManifest([
      {
        ...entry,
        launchOptions: "--app=https://romking.example/rom/1/ejs?token=secret",
      },
    ]),
  );
  assert.throws(() =>
    validateManifest([{ ...entry, appendArgsToExecutable: true }]),
  );
  const autoLaunch = {
    ...entry,
    launchOptions: autoplay + entry.launchOptions + "?steam=1",
  };
  assert.equal(validateManifest([autoLaunch])[0].url, game.url + "?steam=1");
  const imported = appendShortcuts(null, [autoLaunch], browser);
  assert.equal(
    readShortcuts(imported.buffer).entries.get("0").get("launchoptions"),
    autoLaunch.launchOptions,
  );
  for (const launchOptions of [
    "--disable-web-security " + entry.launchOptions,
    autoplay + "--disable-web-security " + entry.launchOptions,
    autoplay + entry.launchOptions + " --disable-web-security",
    autoplay + autoplay + entry.launchOptions,
  ]) {
    assert.throws(() => validateManifest([{ ...entry, launchOptions }]));
  }
  for (const suffix of [
    "?steam=0",
    "?steam=1&token=secret",
    "?steam=1&steam=1",
  ]) {
    assert.throws(() =>
      validateManifest([
        { ...entry, launchOptions: entry.launchOptions + suffix },
      ]),
    );
  }
});

test("recognizes existing shortcuts without the autoplay flag as duplicates", () => {
  const original = appendShortcuts(null, manifest(game), browser).buffer;
  const offset = original.indexOf(Buffer.from(autoplay));
  assert.ok(offset >= 0);
  const legacy = Buffer.concat([
    original.subarray(0, offset),
    original.subarray(offset + autoplay.length),
  ]);
  const result = appendShortcuts(legacy, manifest(game), browser);
  assert.equal(result.added.length, 0);
  assert.equal(result.skipped.length, 1);
  assert.ok(result.buffer.equals(legacy));
});
