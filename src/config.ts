// src/config.ts
export const config = {
  port: parseInt(process.env.PORT || "3000", 10),
  rateLimitRps: parseInt(process.env.RATE_LIMIT_RPS || "10", 10),
  qwenApiUrl: process.env.QWEN_API_URL || "http://localhost:8080",
  qwenTimeoutMs: parseInt(process.env.QWEN_TIMEOUT_MS || "60000", 10),
  hfToken: process.env.HF_TOKEN || "",
  qwenModel: process.env.QWEN_MODEL || "qwen3-coder",
  openrouterApiKey: process.env.OPENROUTER_KEY || "",
  openrouterModel: process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini",
  publicOrigin: process.env.PUBLIC_ORIGIN || "http://localhost:3000",
  tmaLocalPort: parseInt(process.env.TMA_LOCAL_PORT || "3001", 10),
  stateFile: process.env.STATE_FILE || ".spawndock/state.json",
  tunnelPath: process.env.TUNNEL_PATH || "/tunnel/connect",
  previewPrefix: process.env.PREVIEW_PREFIX || "/preview",
  requestTimeoutMs: parseInt(process.env.REQUEST_TIMEOUT_MS || "15000", 10),
};
