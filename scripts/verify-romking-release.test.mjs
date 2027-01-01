import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyRelease } from "./verify-romking-release.mjs";

const SHA = "7f4fec44276656cd23fd506833c0ea4269824a31";
const TAG = "rommking-7f4fec442";
const IMAGE = "shedman214/rommking:7f4fec442";
const ID = "sha256:1234";
const input = {
  sha: SHA,
  container: "rommking",
  baseUrl: "http://localhost:5000",
};

function fixture(overrides = {}) {
  const {
    master = SHA,
    tagged = SHA,
    release = {
      tag_name: TAG,
      draft: false,
      prerelease: false,
      published_at: "2027-01-01T12:00:00Z",
    },
    registry = { schemaVersion: 2 },
    image = IMAGE,
    runningId = ID,
    state = "running",
    health = "healthy",
    heartbeat = { status: "ok" },
    status = 200,
    annotated = false,
  } = overrides;
  const calls = [];
  return {
    calls,
    run(command, args) {
      calls.push([command, ...args]);
      if (command === "git") {
        const refs = [`${master}\trefs/heads/master`];
        if (tagged) {
          refs.push(`${annotated ? "a".repeat(40) : tagged}\trefs/tags/${TAG}`);
          if (annotated) refs.push(`${tagged}\trefs/tags/${TAG}^{}`);
        }
        return refs.join("\n");
      }
      if (command === "gh") {
        if (!release) throw new Error("Not found");
        return JSON.stringify(release);
      }
      if (command === "docker") {
        if (args[0] === "manifest") {
          if (!registry) throw new Error("Missing image");
          return JSON.stringify(registry);
        }
        if (args[0] === "image") return ID;
        if (args[0] === "inspect")
          return [image, runningId, state, health].join("|");
      }
      throw new Error("Unexpected command");
    },
    async fetch(url) {
      assert.equal(String(url), "http://localhost:5000/api/heartbeat/live");
      return { ok: status === 200, status, json: async () => heartbeat };
    },
  };
}

async function result(overrides) {
  return verifyRelease(input, fixture(overrides));
}

test("all checks pass and use read-only commands", async () => {
  const deps = fixture();
  const verified = await verifyRelease(input, deps);
  assert.equal(verified.ok, true);
  assert.equal(verified.checks.length, 7);
  assert.deepEqual(
    deps.calls.map((call) => call.slice(0, 2)),
    [
      ["git", "ls-remote"],
      ["gh", "api"],
      ["docker", "manifest"],
      ["docker", "image"],
      ["docker", "inspect"],
    ],
  );
});

test("accepts an annotated tag pointing at the expected commit", async () => {
  assert.equal((await result({ annotated: true })).ok, true);
});

test("rejects stale master, missing tag, and unpublished release", async () => {
  const verified = await result({
    master: "b".repeat(40),
    tagged: "",
    release: null,
  });
  assert.equal(verified.ok, false);
  assert.deepEqual(
    verified.checks.filter((c) => !c.ok).map((c) => c.name),
    ["Master", "Git tag", "GitHub Release"],
  );
});

test("rejects prereleases and registry image absence", async () => {
  const verified = await result({
    release: {
      tag_name: TAG,
      draft: false,
      prerelease: true,
      published_at: "date",
    },
    registry: null,
  });
  assert.deepEqual(
    verified.checks.filter((c) => !c.ok).map((c) => c.name),
    ["GitHub Release", "Registry image"],
  );
});

test("rejects stale local containers and failing health checks", async () => {
  const verified = await result({
    runningId: "sha256:old",
    health: "unhealthy",
    heartbeat: { status: "error" },
  });
  assert.deepEqual(
    verified.checks.filter((c) => !c.ok).map((c) => c.name),
    ["Running image", "Docker health", "App heartbeat"],
  );
});

test("requires heartbeat without a Docker healthcheck", async () => {
  assert.equal((await result({ health: "not-configured" })).ok, true);
  assert.equal(
    (await result({ health: "not-configured", status: 503 })).ok,
    false,
  );
});

test("rejects malformed input before touching any command", async () => {
  await assert.rejects(
    verifyRelease({ ...input, sha: "short" }, fixture()),
    /full 40-character/,
  );
  await assert.rejects(
    verifyRelease({ ...input, container: "--help" }, fixture()),
    /container name/,
  );
  await assert.rejects(
    verifyRelease(
      { ...input, baseUrl: "http://user:secret@localhost" },
      fixture(),
    ),
    /without credentials/,
  );
});
