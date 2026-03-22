# Qwen search container (SpawnDock API / MCP)

OCI image that installs **@qwen-code/qwen-code** and runs `qwen` as `ENTRYPOINT`. The API server (`repo/api`) invokes this image for `QWEN_MODE=container` MCP search.

## Build

From `repo/api`:

```bash
docker build -t spawndock/qwen-search:local -f docker/qwen-search/Dockerfile .
```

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
  -e QWEN_OAUTH=true \
  spawndock/qwen-search:local \
  --help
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
