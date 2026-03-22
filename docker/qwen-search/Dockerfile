# Qwen Code CLI in a minimal image; knowledge corpus is bind-mounted read-only at runtime.
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/*

# Official Qwen Code CLI (https://www.npmjs.com/package/@qwen-code/qwen-code)
RUN npm install -g @qwen-code/qwen-code@latest

WORKDIR /workspace

# Default corpus mount point (host maps repo/api/knowledge here with :ro)
VOLUME ["/corpus"]

ENTRYPOINT ["qwen"]
