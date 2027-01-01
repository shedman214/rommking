import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs, verifyRelease } from "./verify-romking-release.mjs";

const SHA = "7f4fec44276656cd23fd506833c0ea4269824a31";
const TAG = "rommking-7f4fec442";
const IMAGE = "shedman214/rommking:7f4fec442";
const ID = `sha256:${"a".repeat(64)}`;
const OTHER_ID = `sha256:${"b".repeat(64)}`;
const CHILD = `sha256:${"c".repeat(64)}`;
const ARM_CHILD = `sha256:${"d".repeat(64)}`;
const ATTESTATION = `sha256:${"e".repeat(64)}`;
const MANIFEST_TYPE = "application/vnd.oci.image.manifest.v1+json";

function manifest(digest = ID) {
  return {
    schemaVersion: 2,
    config: {
      mediaType: "application/vnd.oci.image.config.v1+json",
      digest,
    },
  };
}

function descriptor(digest, architecture = "amd64", os = "linux") {
  return {
    mediaType: MANIFEST_TYPE,
    digest,
    platform: { architecture, os },
  };
}

function index(...manifests) {
  return { schemaVersion: 2, manifests };
}

const input = {
  sha: SHA,
  container: "rommking",
  baseUrl: "http://localhost:5000",
};

function fixture(overrides = {}) {
  const {
    master = SHA,
    ancestor = false,
    missingObjects = false,
    comparison = null,
    tagged = SHA,
    release = {
      tag_name: TAG,
      draft: false,
      prerelease: false,
      published_at: "2027-01-01T12:00:00Z",
    },
    registry = manifest(),
    children = {},
    localId = ID,
    image = IMAGE,
    runningId = ID,
    state = "running",
    health = "healthy",
    heartbeat = { status: "ok" },
    status = 200,
    annotated = false,
  } = overrides;
  const calls = [];
  const requests = [];
  return {
    calls,
    requests,
    run(command, args) {
      calls.push([command, ...args]);
      if (command === "git") {
        if (args[0] === "merge-base") {
          if (missingObjects || !ancestor) {
            const error = new Error("Cannot verify ancestor");
            error.status = missingObjects ? 128 : 1;
            throw error;
          }
          return "";
        }
        const refs = [`${master}\trefs/heads/master`];
        if (tagged) {
          refs.push(`${annotated ? "a".repeat(40) : tagged}\trefs/tags/${TAG}`);
          if (annotated) refs.push(`${tagged}\trefs/tags/${TAG}^{}`);
        }
        return refs.join("\n");
      }
      if (command === "docker") {
        if (args[0] === "manifest") {
          if (args[2] === IMAGE) {
            if (!registry) throw new Error("Missing image");
            return JSON.stringify(registry);
          }
          const digest = args[2].split("@")[1];
          if (!children[digest]) throw new Error("Missing child");
          return JSON.stringify(children[digest]);
        }
        if (args[0] === "image") return `${localId}|linux|amd64`;
        if (args[0] === "inspect")
          return [image, runningId, state, health].join("|");
      }
      throw new Error("Unexpected command");
    },
    async fetch(url) {
      requests.push(String(url));
      if (String(url).includes("/releases/tags/")) {
        return { ok: !!release, json: async () => release };
      }
      if (String(url).includes("/compare/")) {
        return { ok: !!comparison, json: async () => comparison };
      }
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
  assert.equal(verified.checks.length, 8);
  assert.ok(deps.requests.some((url) => url.endsWith(`/releases/tags/${TAG}`)));
  assert.deepEqual(
    deps.calls.map((call) => call.slice(0, 2)),
    [
      ["git", "ls-remote"],
      ["docker", "manifest"],
      ["docker", "image"],
      ["docker", "inspect"],
    ],
  );
});

test("accepts an annotated tag pointing at the expected commit", async () => {
  assert.equal((await result({ annotated: true })).ok, true);
});

test("rejects unrelated master, missing tag and release", async () => {
  const verified = await result({
    master: "b".repeat(40),
    tagged: "",
    release: null,
  });
  assert.equal(verified.ok, false);
  assert.deepEqual(
    verified.checks.filter((c) => !c.ok).map((c) => c.name),
    ["Master ancestry", "Git tag", "GitHub Release"],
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
    ["GitHub Release", "Registry image", "Published image digest"],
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
    [
      "Running image",
      "Docker health",
      "Published image digest",
      "App heartbeat",
    ],
  );
});

test("requires heartbeat without a Docker healthcheck", async () => {
  assert.equal((await result({ health: "not-configured" })).ok, true);
  assert.equal(
    (await result({ health: "not-configured", status: 503 })).ok,
    false,
  );
});

test("rejects a republished tag with a different config digest", async () => {
  const verified = await result({ registry: manifest(OTHER_ID) });
  assert.equal(verified.ok, false);
  assert.deepEqual(
    verified.checks.filter((c) => !c.ok).map((c) => c.name),
    ["Published image digest"],
  );
});

test("accepts a Docker schema 2 config digest", async () => {
  const registry = manifest();
  registry.config.mediaType = "application/vnd.docker.container.image.v1+json";
  assert.equal((await result({ registry })).ok, true);
});

test("resolves a platform manifest, skipping other images", async () => {
  const deps = fixture({
    registry: index(
      descriptor(ARM_CHILD, "arm64"),
      descriptor(ATTESTATION, "unknown", "unknown"),
      descriptor(CHILD),
    ),
    children: { [CHILD]: manifest() },
  });
  assert.equal((await verifyRelease(input, deps)).ok, true);
  assert.deepEqual(
    deps.calls.filter((call) => call[1] === "manifest"),
    [
      ["docker", "manifest", "inspect", IMAGE],
      ["docker", "manifest", "inspect", `shedman214/rommking@${CHILD}`],
    ],
  );
});

test("rejects wrong-platform and unavailable child manifests", async () => {
  assert.equal(
    (await result({ registry: index(descriptor(ARM_CHILD, "arm64")) })).ok,
    false,
  );
  assert.equal(
    (await result({ registry: index(descriptor(CHILD)) })).ok,
    false,
  );
});

test("rejects malformed, empty and non-image manifests", async () => {
  const artifact = manifest();
  artifact.config.mediaType = "application/vnd.oci.empty.v1+json";
  for (const registry of [manifest("not-a-digest"), index(), artifact, {}]) {
    assert.equal((await result({ registry })).ok, false);
  }
});

test("rejects excessive platform candidates", async () => {
  const registry = index(...Array(9).fill(descriptor(CHILD)));
  const deps = fixture({ registry });
  assert.equal((await verifyRelease(input, deps)).ok, false);
  assert.equal(deps.calls.filter((call) => call[1] === "manifest").length, 1);
});

test("allows a deployment that is an ancestor of newer master", async () => {
  const deps = fixture({ master: "b".repeat(40), ancestor: true });
  assert.equal((await verifyRelease(input, deps)).ok, true);
  assert.deepEqual(deps.calls[1], [
    "git",
    "merge-base",
    "--is-ancestor",
    SHA,
    "b".repeat(40),
  ]);
});

test("uses public GitHub compare when local objects are missing", async () => {
  const deps = fixture({
    master: "b".repeat(40),
    missingObjects: true,
    comparison: { status: "ahead", merge_base_commit: { sha: SHA } },
  });
  assert.equal((await verifyRelease(input, deps)).ok, true);
  const comparePath = `/compare/${SHA}...${"b".repeat(40)}`;
  assert.ok(deps.requests.some((url) => url.endsWith(comparePath)));
});

test("recovers ancestry from a shallow local checkout", async () => {
  const verified = await result({
    master: "b".repeat(40),
    comparison: { status: "ahead", merge_base_commit: { sha: SHA } },
  });
  assert.equal(verified.ok, true);
});

test("does not accept a diverged GitHub compare result", async () => {
  const verified = await result({
    master: "b".repeat(40),
    missingObjects: true,
    comparison: { status: "diverged", merge_base_commit: { sha: SHA } },
  });
  assert.equal(verified.ok, false);
  assert.equal(verified.checks[0].ok, false);
});

test("supports save/load without gh or registry access", async () => {
  const deps = fixture({ registry: null, release: null });
  const verified = await verifyRelease(
    { ...input, skipRegistry: true, skipGitHubRelease: true },
    deps,
  );
  assert.equal(verified.ok, true);
  assert.deepEqual(
    verified.checks.filter((c) => c.ok === null).map((c) => c.name),
    ["GitHub Release", "Registry image", "Published image digest"],
  );
  assert.ok(!deps.calls.some((call) => call[1] === "manifest"));
  assert.deepEqual(deps.requests, ["http://localhost:5000/api/heartbeat/live"]);
});

test("checks an optional build ID even when registry is skipped", async () => {
  const options = { ...input, skipRegistry: true, expectedImageId: ID };
  assert.equal((await verifyRelease(options, fixture())).ok, true);
  const verified = await verifyRelease(
    { ...options, expectedImageId: OTHER_ID },
    fixture(),
  );
  assert.equal(verified.ok, false);
  assert.equal(
    verified.checks.find((c) => c.name === "Build image digest").ok,
    false,
  );
});

test("parses explicit skips and the expected build ID", () => {
  const args = [SHA, input.container, input.baseUrl];
  assert.deepEqual(
    parseArgs([
      ...args,
      "--skip-registry",
      "--skip-github-release",
      "--expected-image-id",
      ID,
    ]),
    {
      ...input,
      skipRegistry: true,
      skipGitHubRelease: true,
      expectedImageId: ID,
    },
  );
  assert.throws(() => parseArgs([...args, "--unknown"]), /Unknown option/);
  assert.throws(
    () => parseArgs([...args, "--expected-image-id"]),
    /full sha256/,
  );
});

test("rejects malformed input before touching any command", async () => {
  const deps = fixture();
  await assert.rejects(
    verifyRelease({ ...input, expectedImageId: "short" }, deps),
    /full sha256/,
  );
  assert.equal(deps.calls.length, 0);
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
