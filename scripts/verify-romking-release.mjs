import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const REPO = "shedman214/rommking";
const REPO_URL = `https://github.com/${REPO}.git`;
const SHA256 = /^sha256:[a-f0-9]{64}$/;
const CONFIG_TYPES = new Set([
  "application/vnd.docker.container.image.v1+json",
  "application/vnd.oci.image.config.v1+json",
]);
const MANIFEST_TYPES = new Set([
  "application/vnd.docker.distribution.manifest.v2+json",
  "application/vnd.oci.image.manifest.v1+json",
]);
const CONTAINER_FIELDS =
  "{{.Config.Image}}|{{.Image}}|{{.State.Status}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}not-configured{{end}}";

const usage = `Usage: node scripts/verify-romking-release.mjs <full-commit-sha> <container-name> <base-url>

Run on the Docker host, with git, gh (authenticated), Docker and Node installed.
The base URL must reach the container's own RomKing HTTP service.
This command reads remote refs, the Release, Docker manifests and /api/heartbeat/live.
It checks the registry image configuration digest against the running image.
It does not merge, tag, publish, pull, restart or deploy anything.`;

function run(command, args) {
  return execFileSync(command, args, {
    encoding: "utf8",
    timeout: 30_000,
    maxBuffer: 4 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function configDigest(manifest) {
  if (
    manifest?.schemaVersion === 2 &&
    CONFIG_TYPES.has(manifest.config?.mediaType) &&
    SHA256.test(manifest.config?.digest)
  ) {
    return manifest.config.digest;
  }
  return null;
}

function registryMatches(manifest, local, command) {
  if (!SHA256.test(local.id)) return false;
  if (configDigest(manifest) === local.id) return true;
  if (manifest?.schemaVersion !== 2 || !Array.isArray(manifest.manifests)) {
    return false;
  }

  if (!local.os || !local.arch) return false;
  const candidates = manifest.manifests.filter(
    (entry) =>
      MANIFEST_TYPES.has(entry?.mediaType) &&
      SHA256.test(entry.digest) &&
      entry.platform?.os === local.os &&
      entry.platform?.architecture === local.arch,
  );
  if (candidates.length > 8) return false;
  for (const { digest } of candidates) {
    const child = JSON.parse(
      command("docker", ["manifest", "inspect", `${REPO}@${digest}`]),
    );
    if (configDigest(child) === local.id) return true;
  }
  return false;
}

export async function verifyRelease({ sha, container, baseUrl }, deps = {}) {
  if (!/^[a-f0-9]{40}$/.test(sha))
    throw new Error("Expected a full 40-character commit SHA.");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(container)) {
    throw new Error("Expected a Docker container name or ID.");
  }
  const base = new URL(baseUrl);
  if (
    !["http:", "https:"].includes(base.protocol) ||
    base.username ||
    base.password
  ) {
    throw new Error("Expected an HTTP(S) base URL without credentials.");
  }

  const command = deps.run ?? run;
  const request = deps.fetch ?? fetch;
  const short = sha.slice(0, 9);
  const tag = `rommking-${short}`;
  const image = `${REPO}:${short}`;
  const checks = [];

  function record(name, ok, detail) {
    checks.push({ name, ok, detail });
  }

  try {
    const branchRef = "refs/heads/master";
    const tagRef = `refs/tags/${tag}`;
    const lines = command("git", [
      "ls-remote",
      REPO_URL,
      branchRef,
      tagRef,
      `${tagRef}^{}`,
    ]);
    const refs = new Map(
      lines
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const [id, ref] = line.trim().split(/\s+/);
          return [ref, id];
        }),
    );
    const master = refs.get(branchRef);
    const tagged = refs.get(`${tagRef}^{}`) ?? refs.get(tagRef);
    record("Master", master === sha, master || "Master ref not found");
    record("Git tag", tagged === sha, tagged || `${tag} not found`);
  } catch {
    record("Master", false, "Could not read remote Git refs");
    record("Git tag", false, "Could not read remote Git refs");
  }

  try {
    const release = JSON.parse(
      command("gh", [
        "api",
        "--method",
        "GET",
        `repos/${REPO}/releases/tags/${tag}`,
      ]),
    );
    const published =
      release.tag_name === tag &&
      release.draft === false &&
      release.prerelease === false &&
      typeof release.published_at === "string";
    record(
      "GitHub Release",
      published,
      published ? tag : "Release is draft, prerelease or mismatched",
    );
  } catch {
    record("GitHub Release", false, "Release missing or GitHub request failed");
  }

  let manifest;
  try {
    manifest = JSON.parse(command("docker", ["manifest", "inspect", image]));
    const published =
      !!configDigest(manifest) ||
      (manifest?.schemaVersion === 2 &&
        Array.isArray(manifest.manifests) &&
        manifest.manifests.length > 0);
    record(
      "Registry image",
      published,
      published ? image : "Registry manifest missing or invalid",
    );
  } catch {
    record("Registry image", false, "Could not inspect the published image");
  }

  let local;
  try {
    const [localId, os, arch] = command("docker", [
      "image",
      "inspect",
      "--format",
      "{{.Id}}|{{.Os}}|{{.Architecture}}",
      image,
    ]).split("|");
    const output = command("docker", [
      "inspect",
      "--type",
      "container",
      "--format",
      CONTAINER_FIELDS,
      container,
    ]);
    const [ref, id, state, health] = output.split("|");
    const matching =
      (ref === image || ref === `docker.io/${image}`) &&
      SHA256.test(localId) &&
      id === localId &&
      state === "running";
    if (matching) local = { id, os, arch };
    record(
      "Running image",
      matching,
      matching
        ? image
        : "Container is stopped or does not use the expected local image",
    );
    const healthy = health === "healthy" || health === "not-configured";
    record(
      "Docker health",
      healthy,
      health === "not-configured"
        ? "No healthcheck; heartbeat required"
        : health || "Unknown",
    );
  } catch {
    record("Running image", false, "Could not inspect local image/container");
    record("Docker health", false, "Could not inspect container health");
  }

  try {
    const matching = !!local && registryMatches(manifest, local, command);
    record(
      "Published image digest",
      matching,
      matching ? local.id : "Running image does not match a registry manifest",
    );
  } catch {
    record(
      "Published image digest",
      false,
      "Could not resolve registry digest",
    );
  }

  try {
    const response = await request(new URL("/api/heartbeat/live", base), {
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    const heartbeat = response.ok ? await response.json() : null;
    record(
      "App heartbeat",
      response.ok && heartbeat?.status === "ok",
      `HTTP ${response.status}`,
    );
  } catch {
    record("App heartbeat", false, "Heartbeat request failed");
  }

  return { tag, image, checks, ok: checks.every((check) => check.ok) };
}

async function main(args) {
  if (args.length === 1 && ["-h", "--help"].includes(args[0])) {
    console.log(usage);
    return 0;
  }
  if (args.length !== 3) {
    console.error(usage);
    return 2;
  }
  try {
    const result = await verifyRelease({
      sha: args[0],
      container: args[1],
      baseUrl: args[2],
    });
    for (const { name, ok, detail } of result.checks) {
      console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${detail}`);
    }
    return result.ok ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    return 2;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await main(process.argv.slice(2));
}
