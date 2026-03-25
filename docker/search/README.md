# Knowledge search sidecar (`search`)

Production image `spawndock/search:prod`: Qwen Code CLI + HTTP server on port **8790**.

- **Browser:** `GET /knowledge/` — Swagger UI (OpenAPI from `/knowledge/openapi.yaml`).
- **REST:** `GET /knowledge/api/v1/health`, `POST /knowledge/api/v1/search` ({ `query`, optional `locale` }).
- **MCP:** set `SEARCH_REST_API=true` and `SEARCH_API_URL=http://search:8790` on `mcp-server`.

**Rate limits** apply only when `X-Forwarded-For` is set (traffic via Caddy). Direct calls from Docker (e.g. MCP) skip public quotas. Override tiers with JSON env `SEARCH_RATE_LIMIT_TIERS` (see `DEFAULT_TIERS` in `http-server.mjs`).

Build: `docker build -t spawndock/search:local -f docker/search/Dockerfile .` from repo root (needs `openapi/knowledge-v1.yaml`).
