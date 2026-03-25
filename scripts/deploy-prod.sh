#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: $0 <ssh-password> <telegram-bot-token> [ssh-host] [ssh-user] [public-origin]" >&2
  echo "Required env: PROD_QWEN_OAUTH_CREDS (base64 of ~/.qwen/oauth_creds.json). Do not pass OAuth on the CLI." >&2
  exit 1
fi

SSH_PASSWORD="$1"
TELEGRAM_BOT_TOKEN="$2"
if [[ -z "$TELEGRAM_BOT_TOKEN" ]]; then
  echo "Telegram bot token (2nd argument) is empty. Fix CI: pass PROD_TELEGRAM_BOT_TOKEN as arg2, not PROD_QWEN_OAUTH_CREDS." >&2
  exit 1
fi
SSH_HOST="${3:-spawn-dock.w3voice.net}"
SSH_USER="${4:-ops}"
PUBLIC_ORIGIN="${5:-https://spawn-dock.w3voice.net}"
QWEN_OAUTH_CREDS_B64="${PROD_QWEN_OAUTH_CREDS:-}"
if [[ -z "$QWEN_OAUTH_CREDS_B64" ]]; then
  echo "PROD_QWEN_OAUTH_CREDS is required" >&2
  exit 1
fi
TARGET_DIR="/srv/spawndock-api"
BOT_SECRET="$(openssl rand -hex 24)"
API_TOKEN_VALUE="$(openssl rand -hex 32)"
USAGE_ACTOR_SALT_VALUE="$(openssl rand -hex 24)"
OPS_USAGE_PASSWORD_VALUE="$(openssl rand -hex 24)"
BOT_CONTROL_PLANE_URL="http://mcp-server:3000"
PUBLIC_HOST=":80"
TELEGRAM_MINI_APP_SHORT_NAME="tma"

if [[ "$PUBLIC_ORIGIN" =~ ^https://([^/]+)$ ]]; then
  PUBLIC_HOST="${BASH_REMATCH[1]}"
fi

TELEGRAM_BOT_USERNAME="$(
  curl -fsS "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe" \
    | python3 -c 'import json, sys; data = json.load(sys.stdin); result = data.get("result") or {}; username = result.get("username"); 
if not data.get("ok") or not username: raise SystemExit("Could not resolve Telegram bot username from token"); 
print(username, end="")'
)"

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMP_ARCHIVE="$(mktemp /tmp/spawndock-api.XXXXXX.tar.gz)"
TMP_ENV="$(mktemp /tmp/spawndock-api.env.XXXXXX)"
TMP_DEPLOY_REV="$(mktemp /tmp/spawndock-api.rev.XXXXXX)"
BUNDLE_REV="$(git -C "$ROOT_DIR" rev-parse HEAD 2>/dev/null || echo unknown)"

tar \
  --exclude=".git" \
  --exclude="node_modules" \
  --exclude="dist" \
  -C "$ROOT_DIR" \
  -czf "$TMP_ARCHIVE" \
  .

cleanup() {
  rm -f "$TMP_ARCHIVE" "$TMP_ENV" "$TMP_DEPLOY_REV"
}
trap cleanup EXIT

SSH_OPTS=(-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null)
SSH="sshpass -p '$SSH_PASSWORD' ssh ${SSH_OPTS[*]} $SSH_USER@$SSH_HOST"
SCP="sshpass -p '$SSH_PASSWORD' scp ${SSH_OPTS[*]}"

cat > "$TMP_ENV" <<EOF
PUBLIC_HOST=$PUBLIC_HOST
PORT=3000
PUBLIC_ORIGIN=$PUBLIC_ORIGIN
STATE_FILE=/app/.spawndock/state.json
SPAWNDOCK_BOT_SECRET=$BOT_SECRET
API_TOKEN=$API_TOKEN_VALUE
TELEGRAM_BOT_TOKEN=$TELEGRAM_BOT_TOKEN
TELEGRAM_BOT_USERNAME=$TELEGRAM_BOT_USERNAME
TELEGRAM_MINI_APP_SHORT_NAME=$TELEGRAM_MINI_APP_SHORT_NAME
CONTROL_PLANE_URL=$BOT_CONTROL_PLANE_URL
BOT_POLL_TIMEOUT=25
RATE_LIMIT_RPS=10
QWEN_MODE=http
SEARCH_REST_API=true
SEARCH_API_URL=http://search:8790
QWEN_API_URL=http://search:8790
QWEN_TIMEOUT_MS=60000
QWEN_CODE_COMMAND=qwen
QWEN_CODE_AUTH_TYPE=qwen-oauth
QWEN_CONTAINER_IMAGE=spawndock/search:prod
QWEN_KNOWLEDGE_HOST_PATH=${TARGET_DIR}/knowledge
PROD_QWEN_OAUTH_CREDS=${QWEN_OAUTH_CREDS_B64}
QWEN_OAUTH_CREDS_B64=${QWEN_OAUTH_CREDS_B64}
HF_TOKEN=
USAGE_DATABASE_PATH=/data/usage/events.sqlite
USAGE_ACTOR_SALT=$USAGE_ACTOR_SALT_VALUE
OPS_USAGE_USER=ops
OPS_USAGE_PASSWORD=$OPS_USAGE_PASSWORD_VALUE
EOF

eval "$SSH 'mkdir -p $TARGET_DIR/data/state $TARGET_DIR/data/usage $TARGET_DIR/knowledge'"
eval "$SCP '$TMP_ARCHIVE' $SSH_USER@$SSH_HOST:$TARGET_DIR/release.tar.gz"
eval "$SCP '$TMP_ENV' $SSH_USER@$SSH_HOST:$TARGET_DIR/.env"
eval "$SSH 'chmod 0600 $TARGET_DIR/.env'"
# Clean the old checkout before extracting the new bundle so deleted repo files do not survive on the VPS.
eval "$SSH 'find $TARGET_DIR -mindepth 1 -maxdepth 1 ! -name data ! -name .env ! -name release.tar.gz ! -name .deploy-revision -exec rm -rf {} +'"
eval "$SSH 'cd $TARGET_DIR && tar -xzf release.tar.gz && rm -f release.tar.gz'"
{
  printf '%s\n' "$BUNDLE_REV"
  date -u +%Y-%m-%dT%H:%M:%SZ
} >"$TMP_DEPLOY_REV"
eval "$SCP '$TMP_DEPLOY_REV' $SSH_USER@$SSH_HOST:$TARGET_DIR/.deploy-revision"

# One remote bash script avoids broken nested quoting and guarantees compose runs in the deploy directory.
eval "$SSH 'cd $TARGET_DIR && bash scripts/remote-up-prod.sh'"

HEALTH_URL="${PUBLIC_ORIGIN%/}/health"
eval "$SSH 'curl -fsS $HEALTH_URL'"

echo "Deployed SpawnDock API to $PUBLIC_ORIGIN (health: $HEALTH_URL)"
echo "Bundle git: $BUNDLE_REV — verify remote-up-prod output lists search and ps -a shows it running or starting."
echo "API_TOKEN stored in remote $TARGET_DIR/.env (use Telegram /gettoken or read file on host)."
echo "Usage dashboard: ${PUBLIC_ORIGIN}/ops/usage — Basic auth: user ops, password in remote .env (OPS_USAGE_PASSWORD)."
