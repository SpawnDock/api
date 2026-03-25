#!/usr/bin/env sh
set -eu

ensure_oauth_file() {
  creds_b64="${PROD_QWEN_OAUTH_CREDS:-${QWEN_OAUTH_CREDS_B64:-}}"
  if [ -z "${creds_b64}" ]; then
    return 0
  fi

  mkdir -p "${HOME}/.qwen"
  printf "%s" "${creds_b64}" | base64 -d > "${HOME}/.qwen/oauth_creds.json"
  chmod 600 "${HOME}/.qwen/oauth_creds.json"
}

ensure_oauth_file

if [ "${QWEN_SEARCH_SERVER:-}" = "1" ] || [ "${SEARCH_SERVER:-}" = "1" ]; then
  exec node /opt/search/http-server.mjs
fi

exec /usr/local/bin/qwen-search "$@"
