function normalizeBotUsername(value: string): string {
  return value.trim().replace(/^@+/, "");
}

function normalizeMiniAppShortName(value: string): string {
  return value.trim().replace(/^\/+/, "").replace(/\/+$/, "");
}

function normalizeSlug(value: string): string {
  return value.trim();
}

function readPublicOrigin(value: string): string {
  const url = new URL(value);
  url.pathname = "";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

export function buildTelegramMiniAppUrl(botUsername: string, miniAppShortName: string, slug: string): string {
  const normalizedBotUsername = normalizeBotUsername(botUsername);
  const normalizedMiniAppShortName = normalizeMiniAppShortName(miniAppShortName);
  const normalizedSlug = normalizeSlug(slug);

  if (!normalizedBotUsername) {
    throw new Error("Telegram bot username is required");
  }

  if (!normalizedMiniAppShortName) {
    throw new Error("Telegram mini app short name is required");
  }

  if (!normalizedSlug) {
    throw new Error("Project slug is required");
  }

  return `https://t.me/${encodeURIComponent(normalizedBotUsername)}/${encodeURIComponent(normalizedMiniAppShortName)}?startapp=${encodeURIComponent(normalizedSlug)}`;
}

export function buildGatewayMiniAppUrl(publicUrl: string, slug: string): string {
  const normalizedSlug = normalizeSlug(slug);

  if (!normalizedSlug) {
    throw new Error("Project slug is required");
  }

  return `${readPublicOrigin(publicUrl)}/tma?tgWebAppStartParam=${encodeURIComponent(normalizedSlug)}`;
}
