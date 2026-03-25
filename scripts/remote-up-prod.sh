#!/usr/bin/env bash
# Run on the production host inside the extracted API tree (e.g. /srv/spawndock-api).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
export COMPOSE_FILE=docker-compose.prod.yml

echo "=== remote-up-prod: ROOT=$ROOT ==="
mkdir -p "$ROOT/data/usage"
chmod 755 "$ROOT/data/usage" 2>/dev/null || true

if [[ -f .deploy-revision ]]; then
  echo "=== bundle revision ==="
  cat .deploy-revision || true
fi

if ! grep -q '^  search:' docker-compose.prod.yml; then
  echo "ERROR: docker-compose.prod.yml missing search service (stale extract or wrong directory)." >&2
  exit 1
fi

# Reject no-op search stubs (e.g. command: sh -c 'exit 0').
echo "=== validate search service (must use image ENTRYPOINT, not exit 0 stub) ==="
if docker compose config --format json 2>/dev/null | python3 -c "
import json, sys
c = json.load(sys.stdin)
qs = c.get('services', {}).get('search')
if not qs:
    print('ERROR: resolved config missing search', file=sys.stderr)
    sys.exit(1)
cmd = qs.get('command')
if cmd is None:
    print('search: no command override — OK (ENTRYPOINT runs)')
    sys.exit(0)
parts = cmd if isinstance(cmd, list) else [cmd]
flat = ' '.join(str(p) for p in parts)
print('search command:', flat)
if 'exit 0' in flat:
    print(
        'ERROR: search uses a no-op command. Delete any \"command:\" block under search in docker-compose.prod.yml, then redeploy.',
        file=sys.stderr,
    )
    sys.exit(1)
sys.exit(0)
"; then
  :
else
  echo "ERROR: search command check failed (see above)." >&2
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
