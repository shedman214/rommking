# RomKing release verification

After publishing and deploying a RomKing build, run on a host with access to
the running Docker container. Use Node 22 or newer, Git, and Docker. The URL
must reach the selected container's HTTP service directly.

## Kingtower (Docker save/load)

Images built on Animeking and transferred with Docker save/load do not have a
registry manifest. On the build host, record the image ID before transfer:

```sh
docker image inspect --format '{{.Id}}' shedman214/rommking:SHORT_SHA
```

Then on Kingtower:

```sh
node scripts/verify-romking-release.mjs FULL_COMMIT_SHA CONTAINER_NAME http://localhost:PORT --skip-registry --expected-image-id BUILD_IMAGE_ID
```

Replace the placeholders with the actual commit, container, port and full
`sha256:` image ID. The expected build ID is optional but recommended; it
verifies that the running image is identical to the image built on Animeking.
Without it, the local image tag and container ID are checked, not the image on
the build host.

The public GitHub Release check uses the unauthenticated GitHub API, so no
`gh` installation or token is necessary. If that API is unavailable, append
`--skip-github-release` to explicitly skip the check.

## Registry-backed deployments

For images published to a registry, omit `--skip-registry`:

```sh
node scripts/verify-romking-release.mjs FULL_COMMIT_SHA CONTAINER_NAME http://localhost:PORT
```

The verifier compares the image's configuration digest against the registry
manifest for the local operating system and architecture (up to eight
candidates). This identifies the runnable image configuration and layer
contents, not the entire registry manifest index digest.

## What is checked

- The remote release tag points at the expected commit, and that commit is an
  ancestor of (or equal to) remote master. Local Git ancestry is preferred;
  if local ancestry cannot be proved, a public GitHub comparison is used.
- Published GitHub Release, registry tag and registry image digest, unless
  explicitly skipped.
- Matching local image ID and running container, optional build image ID,
  Docker health, and application heartbeat.

Skipped checks are printed as `SKIP`, not `PASS`. A successful check is a
release consistency check, not a full application smoke test.

Exit status: 0 = all non-skipped checks passed; 1 = a check failed;
2 = invalid usage. No commands mutate repository refs, images or containers.

Run the isolated tests with:

```sh
node --test scripts/verify-romking-release.test.mjs
```
