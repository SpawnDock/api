// src/telegram/bot-setup.ts
import { createLogger } from "../utils/logger.js";

const log = createLogger("telegram");
const TG_API = "https://api.telegram.org/bot";

export function buildSetMenuButtonPayload(webappUrl: string, text: string) {
  return {
    menu_button: {
      type: "web_app",
      text,
      web_app: { url: webappUrl },
    },
  };
}

export function buildSetWebhookPayload(url: string) {
  return { url };
}

export async function setupTelegramBot(botToken: string, webappUrl: string, description: string): Promise<{ botUrl: string }> {
  const base = `${TG_API}${botToken}`;

  // Set menu button
  const menuPayload = buildSetMenuButtonPayload(webappUrl, "Open App");
  const menuRes = await fetch(`${base}/setChatMenuButton`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(menuPayload),
  });
  if (!menuRes.ok) {
    const err = await menuRes.text();
    throw new Error(`setChatMenuButton failed: ${err}`);
  }

  // Set description
  await fetch(`${base}/setMyDescription`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ description }),
  });

  // Get bot info for URL
  const meRes = await fetch(`${base}/getMe`);
  const meData = await meRes.json() as { result: { username: string } };

  log.info("Bot configured", { username: meData.result.username });

  return { botUrl: `https://t.me/${meData.result.username}` };
}
