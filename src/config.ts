// src/config.ts
function readQwenMode(): "http" | "cli" | "container" {
  const raw = (process.env.QWEN_MODE || "http").toLowerCase();
  if (raw === "cli" || raw === "container") return raw;
  return "http";
}

function readContainerRuntime(): "docker" | "podman" {
  const raw = (process.env.QWEN_CONTAINER_RUNTIME || "docker").toLowerCase();
  return raw === "podman" ? "podman" : "docker";
}

export const config = {
  port: parseInt(process.env.PORT || "3000", 10),
  botSecret: process.env.SPAWNDOCK_BOT_SECRET || "spawndock-dev-bot-secret",
  telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME || "",
  telegramMiniAppShortName: process.env.TELEGRAM_MINI_APP_SHORT_NAME || "tma",
  rateLimitRps: parseInt(process.env.RATE_LIMIT_RPS || "10", 10),
  get qwenMode() {
    return readQwenMode();
  },
  /** Base URL for knowledge search sidecar (no path suffix). */
  searchApiBaseUrl: process.env.SEARCH_API_URL || process.env.QWEN_API_URL || "http://localhost:8080",
  /** When true, HTTP mode uses POST /knowledge/api/v1/search instead of OpenAI-compatible chat. */
  searchRestApi:
    process.env.SEARCH_REST_API === "1" || process.env.SEARCH_REST_API?.toLowerCase() === "true",
  qwenApiUrl: process.env.QWEN_API_URL || "http://localhost:8080",
  qwenTimeoutMs: parseInt(process.env.QWEN_TIMEOUT_MS || "60000", 10),
  qwenCodeCommand: process.env.QWEN_CODE_COMMAND || "qwen",
  qwenCodeCwd: process.env.QWEN_CODE_CWD || process.cwd(),
  qwenCodeAuthType: (process.env.QWEN_CODE_AUTH_TYPE || "qwen-oauth") as "qwen-oauth" | "openai",
  qwenContainerImage: process.env.QWEN_CONTAINER_IMAGE || "spawndock/search:local",
  qwenContainerRuntime: readContainerRuntime(),
  qwenContainerCorpusPath: process.env.QWEN_CONTAINER_CORPUS_PATH || "/corpus",
  get qwenKnowledgeHostPath() {
    return process.env.QWEN_KNOWLEDGE_HOST_PATH || "";
  },
  qwenContainerMaxStdoutBytes: parseInt(process.env.QWEN_CONTAINER_MAX_STDOUT_BYTES || "524288", 10),
  qwenContainerMaxStderrBytes: parseInt(process.env.QWEN_CONTAINER_MAX_STDERR_BYTES || "65536", 10),
  hfToken: process.env.HF_TOKEN || "",
  qwenModel: process.env.QWEN_MODEL || "qwen3-coder",
  openrouterApiKey: process.env.OPENROUTER_KEY || "",
  openrouterModel: process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini",
  publicOrigin: process.env.PUBLIC_ORIGIN || "https://spawn-dock.w3voice.net",
  tmaLocalPort: parseInt(process.env.TMA_LOCAL_PORT || "3001", 10),
  stateFile: process.env.STATE_FILE || ".spawndock/state.json",
  tunnelPath: process.env.TUNNEL_PATH || "/tunnel/connect",
  previewPrefix: process.env.PREVIEW_PREFIX || "/preview",
  requestTimeoutMs: parseInt(process.env.REQUEST_TIMEOUT_MS || "15000", 10),
  apiToken: process.env.API_TOKEN?.trim() || "",
  qwenOauthCredsB64:
    process.env.PROD_QWEN_OAUTH_CREDS?.trim() ||
    process.env.QWEN_OAUTH_CREDS_B64?.trim() ||
    "",
};
