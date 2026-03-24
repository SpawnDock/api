#!/usr/bin/env bash
# Run on the production host inside the extracted API tree (e.g. /srv/spawndock-api).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
export COMPOSE_FILE=docker-compose.prod.yml

echo "=== remote-up-prod: ROOT=$ROOT ==="
if [[ -f .deploy-revision ]]; then
  echo "=== bundle revision ==="
  cat .deploy-revision || true
fi

if ! grep -q '^  qwen-search:' docker-compose.prod.yml; then
  echo "ERROR: docker-compose.prod.yml missing qwen-search (stale extract or wrong directory)." >&2
  exit 1
fi

echo "=== docker compose config --services ==="
docker compose config --services

echo "=== docker compose build ==="
docker compose build

echo "=== docker compose up ==="
docker compose up -d --remove-orphans --force-recreate

echo "=== docker compose ps -a ==="
docker compose ps -a
