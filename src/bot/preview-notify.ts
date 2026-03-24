// src/bot/preview-notify.ts
import type { StoreState } from "../types.js";
import { buildLaunchUrl } from "../projects.js";
import { buildGatewayMiniAppUrl, buildTelegramMiniAppUrl } from "./links.js";
import { sendMessage } from "./telegram.js";
import { config } from "../config.js";
import { getUserLocale } from "./user-locale-state.js";
import { linkButtonLabels, previewReadyMessage } from "./i18n.js";

/**
 * When the control plane has Telegram credentials, notify the project owner that preview is reachable.
 * Best-effort: failures are logged only.
 */
export async function notifyOwnerPreviewReady(input: {
  state: StoreState;
  ownerTelegramId: number;
  slug: string;
}): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const botUsername = process.env.TELEGRAM_BOT_USERNAME?.trim();
  const miniAppShortName = process.env.TELEGRAM_MINI_APP_SHORT_NAME?.trim();
  if (!token || !botUsername || !miniAppShortName) {
    return;
  }

  const locale = getUserLocale(input.state, input.ownerTelegramId);
  const previewUrl = buildLaunchUrl(config.publicOrigin, input.slug, config.previewPrefix);
  const tmaUrl = buildGatewayMiniAppUrl(previewUrl, input.slug);
  const telegramMiniAppUrl = buildTelegramMiniAppUrl(botUsername, miniAppShortName, input.slug);

  const html = previewReadyMessage(locale, input.slug, previewUrl, telegramMiniAppUrl, tmaUrl);

  await sendMessage(token, input.ownerTelegramId, html, {
    tmaUrl,
    previewUrl,
    telegramMiniAppUrl,
    buttonLabels: linkButtonLabels(locale),
  });
}
