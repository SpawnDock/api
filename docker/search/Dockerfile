# Knowledge search sidecar: Qwen Code CLI + public /knowledge REST (see PRD-public-knowledge-search-service.md).
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/*

RUN npm install -g @qwen-code/qwen-code@latest

WORKDIR /workspace

COPY docker/search/entrypoint.sh /usr/local/bin/qwen-entrypoint
COPY docker/search/qwen-search.sh /usr/local/bin/qwen-search
COPY docker/search/http-server.mjs /opt/search/http-server.mjs
COPY docker/search/knowledge-rank.mjs /opt/search/knowledge-rank.mjs
COPY openapi/knowledge-v1.yaml /opt/search/openapi.yaml
COPY knowledge /opt/search/knowledge

RUN chmod +x /usr/local/bin/qwen-entrypoint /usr/local/bin/qwen-search /opt/search/http-server.mjs

VOLUME ["/corpus"]

ENTRYPOINT ["qwen-entrypoint"]
