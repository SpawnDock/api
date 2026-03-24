// src/bot/config.ts
export interface BotConfig {
  telegramBotToken: string;
  telegramBotUsername: string;
  telegramMiniAppShortName: string;
  controlPlaneUrl: string;
  controlPlaneBotSecret: string;
  pollingTimeout: number;
  apiToken: string;
}

export function readBotConfig(): BotConfig {
  const token = readRequiredEnv("TELEGRAM_BOT_TOKEN", "TG_BOT_KEY");
  const botUsername = readRequiredEnv("TELEGRAM_BOT_USERNAME");
  const miniAppShortName = readRequiredEnv("TELEGRAM_MINI_APP_SHORT_NAME");

  return {
    telegramBotToken: token,
    telegramBotUsername: botUsername,
    telegramMiniAppShortName: miniAppShortName,
    controlPlaneUrl: process.env.CONTROL_PLANE_URL || "http://localhost:3000",
    controlPlaneBotSecret: process.env.SPAWNDOCK_BOT_SECRET || "spawndock-dev-bot-secret",
    pollingTimeout: parseInt(process.env.BOT_POLL_TIMEOUT || "25", 10),
    apiToken: process.env.API_TOKEN?.trim() || "",
  };
}

function readRequiredEnv(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) {
      return value;
    }
  }

  throw new Error(`${names.join(" or ")} is required`);
}
