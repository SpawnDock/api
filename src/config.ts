// src/config.ts
export const config = {
  port: parseInt(process.env.PORT || "3000", 10),
  rateLimitRps: parseInt(process.env.RATE_LIMIT_RPS || "10", 10),
  qwenApiUrl: process.env.QWEN_API_URL || "http://localhost:8080",
  qwenTimeoutMs: parseInt(process.env.QWEN_TIMEOUT_MS || "60000", 10),
  hfToken: process.env.HF_TOKEN || "",
  qwenModel: process.env.QWEN_MODEL || "qwen3-coder",
};
