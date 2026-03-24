// src/bot/preview-notify.ts
import { buildLaunchUrl } from "../projects.js";
import { buildGatewayMiniAppUrl, buildTelegramMiniAppUrl } from "./links.js";
import { sendMessage } from "./telegram.js";
import { config } from "../config.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => s
  .replace(/&/g, "&amp;")
  .replace(/"/g, "&quot;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;");

function renderLink(url: string): string {
  return `<a href="${escAttr(url)}">${esc(url)}</a>`;
}

/**
 * When the control plane has Telegram credentials, notify the project owner that preview is reachable.
 * Best-effort: failures are logged only.
 */
export async function notifyOwnerPreviewReady(input: {
  ownerTelegramId: number;
  slug: string;
}): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const botUsername = process.env.TELEGRAM_BOT_USERNAME?.trim();
  const miniAppShortName = process.env.TELEGRAM_MINI_APP_SHORT_NAME?.trim();
  if (!token || !botUsername || !miniAppShortName) {
    return;
  }

  const previewUrl = buildLaunchUrl(config.publicOrigin, input.slug, config.previewPrefix);
  const tmaUrl = buildGatewayMiniAppUrl(previewUrl, input.slug);
  const telegramMiniAppUrl = buildTelegramMiniAppUrl(botUsername, miniAppShortName, input.slug);

  const html = [
    `Проект <b>${esc(input.slug)}</b>: локальный сервер подключён, превью доступно.`,
    "",
    `Preview URL: ${renderLink(previewUrl)}`,
    `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
    `TMA URL: ${renderLink(tmaUrl)}`,
  ].join("\n");

  await sendMessage(token, input.ownerTelegramId, html, {
    tmaUrl,
    previewUrl,
    telegramMiniAppUrl,
  });
}
