// src/bot/config.ts
export interface BotConfig {
  telegramBotToken: string;
  controlPlaneUrl: string;
  pollingTimeout: number;
}

export function readBotConfig(): BotConfig {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is required");
  return {
    telegramBotToken: token,
    controlPlaneUrl: process.env.CONTROL_PLANE_URL || "http://localhost:3000",
    pollingTimeout: parseInt(process.env.BOT_POLL_TIMEOUT || "25", 10),
  };
}
