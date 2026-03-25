# Qwen search container (legacy Docker path)

**Production sidecar:** use [docker/search/](../search/README.md) and image `spawndock/search:*`. `docker-compose.prod.yml` builds from `docker/search/Dockerfile`. This folder remains for older references.

OCI image that installs **@qwen-code/qwen-code** and runs `qwen-search` as `ENTRYPOINT`. The API server (`repo/api`) invokes this image for `QWEN_MODE=container` MCP search (image name defaults to `spawndock/search:local` in config).

## Build

From `repo/api`:

```bash
docker build -t spawndock/qwen-search:local -f docker/qwen-search/Dockerfile .
```

## Runtime contract

- `ENTRYPOINT` is `qwen-search` (wrapper over `qwen --output-format json --prompt "<TERM>"`).
- At container start it decodes `PROD_QWEN_OAUTH_CREDS` (or `QWEN_OAUTH_CREDS_B64`) into `~/.qwen/oauth_creds.json`.
- Knowledge directory is mounted read-only.

## Volume contract (read-only)

| Host path | Container path | Mode |
|-----------|------------------|------|
| Absolute path to `repo/api/knowledge` | `/corpus` | **read-only** (`:ro`) |

The Node host still ranks excerpts via `searchLocalKnowledgeContext`; the mount satisfies the isolation spec and allows future prompts that reference `/corpus` directly.

## Example manual run

Replace `/abs/path/to/repo/api/knowledge` with your checkout:

```bash
docker run --rm \
  -v /abs/path/to/repo/api/knowledge:/corpus:ro \
  -e PROD_QWEN_OAUTH_CREDS="$(cat ~/.qwen/oauth_creds.json | base64 -w0)" \
  spawndock/qwen-search:local \
  --term "how to build TON mini app auth flow"
```

Pass auth / API keys only via `-e` as required by your Qwen CLI setup; do not bake secrets into the image.

## Refreshing documentation without rebuilding the image

The image does **not** embed `knowledge/`. Update markdown on the host (or in the deployment volume), then:

- **Docker Compose / VM**: restart the API process so new `docker run` invocations see the updated bind source, or rely on the next request if the mount is already live (bind mounts reflect host changes immediately; cached handles in long-lived containers are N/A because we use `docker run --rm` per search).

- **Kubernetes**: update the ConfigMap/Volume content and roll the API deployment, or mount a PVC that you refresh out-of-band.

## Rolling updates

1. Ship new `knowledge/` content to the host (git pull, artifact, or volume snapshot).
2. No image rebuild is required unless the Qwen CLI version must change.
3. Restart API pods/services if you change env vars (`QWEN_CONTAINER_*`).
