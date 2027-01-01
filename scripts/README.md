# RomKing release verification

After publishing and deploying a RomKing build, run from a checkout on a host with access to the running Docker container:

```sh
node scripts/verify-romking-release.mjs FULL_COMMIT_SHA CONTAINER_NAME http://localhost:PORT
```

Replace all three placeholders. Use Node 22 or newer, Git, an authenticated
GitHub CLI (`gh`), and Docker. The URL must reach the selected container's
HTTP service directly.

The verifier checks the remote master and release tag, published GitHub
Release, registry tag availability, running container's local image ID,
Docker health, the published image configuration digest, and the application
heartbeat. For a multi-platform image, it checks the registry manifests for
the local image's operating system and architecture (up to eight candidates).
An image configuration digest identifies the runnable image configuration and
layer contents; it is not the digest of the registry's entire manifest index.
A successful check is a release consistency check, not a full application
smoke test.

Exit status: 0 = all checks passed; 1 = a check failed; 2 = invalid usage.
No commands mutate repository refs, images, or running containers.

Run the isolated tests with:

```sh
node --test scripts/verify-romking-release.test.mjs
```
