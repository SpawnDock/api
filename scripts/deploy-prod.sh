#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 6 ]]; then
  echo "Usage: $0 <ssh-user> <ssh-host> <ssh-password> <telegram-bot-token> <telegram-bot-username> <mini-app-short-name> [public-origin]" >&2
  exit 1
fi

SSH_USER="$1"
SSH_HOST="$2"
SSH_PASSWORD="$3"
TELEGRAM_BOT_TOKEN="$4"
TELEGRAM_BOT_USERNAME="$5"
TELEGRAM_MINI_APP_SHORT_NAME="$6"
PUBLIC_ORIGIN="${7:-http://$SSH_HOST:3000}"
TARGET_DIR="/srv/spawndock-api"
BOT_SECRET="$(openssl rand -hex 24)"
BOT_CONTROL_PLANE_URL="http://mcp-server:3000"

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMP_ARCHIVE="$(mktemp /tmp/spawndock-api.XXXXXX.tar.gz)"

tar \
  --exclude=".git" \
  --exclude="node_modules" \
  --exclude="dist" \
  -C "$ROOT_DIR" \
  -czf "$TMP_ARCHIVE" \
  .

cleanup() {
  rm -f "$TMP_ARCHIVE"
}
trap cleanup EXIT

SSH_OPTS=(-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null)
SSH="sshpass -p '$SSH_PASSWORD' ssh ${SSH_OPTS[*]} $SSH_USER@$SSH_HOST"
SCP="sshpass -p '$SSH_PASSWORD' scp ${SSH_OPTS[*]}"

eval "$SSH 'mkdir -p $TARGET_DIR/data/state'"
eval "$SCP '$TMP_ARCHIVE' $SSH_USER@$SSH_HOST:$TARGET_DIR/release.tar.gz"
eval "$SSH 'cd $TARGET_DIR && tar -xzf release.tar.gz && rm -f release.tar.gz'"
eval "$SSH \"cat > $TARGET_DIR/.env <<'EOF'
PORT=3000
PUBLIC_ORIGIN=$PUBLIC_ORIGIN
STATE_FILE=/app/.spawndock/state.json
SPAWNDOCK_BOT_SECRET=$BOT_SECRET
TELEGRAM_BOT_TOKEN=$TELEGRAM_BOT_TOKEN
TELEGRAM_BOT_USERNAME=$TELEGRAM_BOT_USERNAME
TELEGRAM_MINI_APP_SHORT_NAME=$TELEGRAM_MINI_APP_SHORT_NAME
CONTROL_PLANE_URL=$BOT_CONTROL_PLANE_URL
BOT_POLL_TIMEOUT=25
RATE_LIMIT_RPS=10
QWEN_MODE=http
QWEN_API_URL=http://localhost:8080
QWEN_TIMEOUT_MS=60000
QWEN_CODE_COMMAND=qwen
QWEN_CODE_AUTH_TYPE=qwen-oauth
EOF\""
eval "$SSH 'cd $TARGET_DIR && docker compose -f docker-compose.prod.yml up -d --build'"
eval "$SSH 'curl -fsS $PUBLIC_ORIGIN/health'"

echo "Deployed SpawnDock API to $PUBLIC_ORIGIN"
