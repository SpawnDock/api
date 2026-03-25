// src/bot/i18n.ts
import type { BotLocale } from "../types.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => s
  .replace(/&/g, "&amp;")
  .replace(/"/g, "&quot;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;");

function renderLink(url: string): string {
  return `<a href="${escAttr(url)}">${esc(url)}</a>`;
}

export function linkButtonLabels(locale: BotLocale): {
  openTma: string;
  openPreview: string;
  openTelegramLink: string;
} {
  if (locale === "ru") {
    return {
      openTma: "Открыть TMA",
      openPreview: "Открыть Preview",
      openTelegramLink: "Открыть Telegram Link",
    };
  }
  return {
    openTma: "Open TMA",
    openPreview: "Open Preview",
    openTelegramLink: "Open Telegram Link",
  };
}

export function welcomeMessage(locale: BotLocale): string {
  if (locale === "ru") {
    return [
      "SpawnDock бот готов.",
      "",
      "Команды:",
      "/new &lt;название проекта&gt; — создать проект и получить ссылку (или команду) для spawn-dock",
      "/launch &lt;slug&gt; — получить TMA и preview ссылки проекта",
      "/gettoken — показать общий API_TOKEN для MCP и dev tunnel",
      "/lang &lt;en|ru&gt; — язык интерфейса",
      "/help — показать справку",
    ].join("\n");
  }
  return [
    "SpawnDock bot is ready.",
    "",
    "Commands:",
    "/new &lt;project title&gt; — create a project and get the spawn-dock link (or command)",
    "/launch &lt;slug&gt; — get TMA and preview links for the project",
    "/gettoken — show shared API_TOKEN for MCP and dev tunnel",
    "/lang &lt;en|ru&gt; — interface language",
    "/help — show this help",
  ].join("\n");
}

export function getTokenMessage(locale: BotLocale, token: string): string {
  if (token.length === 0) {
    return locale === "ru"
      ? "API_TOKEN не настроен на сервере."
      : "API_TOKEN is not configured on the server.";
  }

  if (locale === "ru") {
    return [
      "Общий токен для MCP и dev tunnel:",
      `<code>${esc(token)}</code>`,
      "",
      "Пример:",
      "<code>export API_TOKEN=...</code>",
    ].join("\n");
  }

  return [
    "Shared token for MCP and dev tunnel:",
    `<code>${esc(token)}</code>`,
    "",
    "Example:",
    "<code>export API_TOKEN=...</code>",
  ].join("\n");
}

export function unknownMessage(locale: BotLocale): string {
  if (locale === "ru") {
    return "Не понял команду.\n\nИспользуй /new, /launch, /gettoken или /help.";
  }
  return "I did not understand that command.\n\nUse /new, /launch, /gettoken, or /help.";
}

export function launchUsageMessage(locale: BotLocale): string {
  if (locale === "ru") {
    return "Используй /launch &lt;slug&gt;, чтобы получить preview URL и текущий статус туннеля.";
  }
  return "Use /launch &lt;slug&gt; to get the preview URL and current tunnel status.";
}

export function createdMessage(
  locale: BotLocale,
  slug: string,
  bootstrapCmd: string,
  previewUrl: string,
  telegramMiniAppUrl: string,
  tmaUrl: string,
): string {
  if (locale === "ru") {
    return [
      `Проект ${esc(slug)} создан.`,
      "",
      "1. Запусти bootstrap-команду локально:",
      `<code>${esc(bootstrapCmd)}</code>`,
      "",
      "Эту команду можно запускать повторно для этого проекта.",
      "",
      "2. После bootstrap запусти:",
      "<code>pnpm run dev</code>",
      "",
      "Ссылки:",
      `Preview URL: ${renderLink(previewUrl)}`,
      `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
      `TMA URL: ${renderLink(tmaUrl)}`,
    ].join("\n");
  }
  return [
    `Project ${esc(slug)} created.`,
    "",
    "1. Run the bootstrap command locally:",
    `<code>${esc(bootstrapCmd)}</code>`,
    "",
    "You can run this command again for the same project.",
    "",
    "2. After bootstrap, run:",
    "<code>pnpm run dev</code>",
    "",
    "Links:",
    `Preview URL: ${renderLink(previewUrl)}`,
    `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
    `TMA URL: ${renderLink(tmaUrl)}`,
  ].join("\n");
}

export function launchMessage(
  locale: BotLocale,
  slug: string,
  status: "connected" | "offline",
  tmaUrl: string,
  previewUrl: string,
  telegramMiniAppUrl: string,
): string {
  const statusLabel = locale === "ru" ? "Статус туннеля" : "Tunnel status";
  const offlineHint = locale === "ru"
    ? "Если preview офлайн, запусти <code>npm run agent</code> в каталоге проекта."
    : "If preview is offline, run <code>npm run agent</code> in the project directory.";

  return [
    locale === "ru" ? `Проект <b>${esc(slug)}</b>.` : `Project <b>${esc(slug)}</b>.`,
    "",
    `${statusLabel}: <b>${esc(status)}</b>`,
    `TMA URL: ${renderLink(tmaUrl)}`,
    `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
    `Preview URL: ${renderLink(previewUrl)}`,
    "",
    offlineHint,
  ].join("\n");
}

export function ackCreatingProject(locale: BotLocale): string {
  return locale === "ru"
    ? "Создаю проект и готовлю ссылку на рабочее окружение..."
    : "Creating the project and preparing the workspace link...";
}

export function ackCheckingLaunch(locale: BotLocale): string {
  return locale === "ru"
    ? "Проверяю текущий статус проекта..."
    : "Checking the current project status...";
}

export function errCreateProject(locale: BotLocale): string {
  return locale === "ru"
    ? "Не удалось создать проект. Убедись, что сервер запущен, и попробуй ещё раз."
    : "Could not create the project. Make sure the server is running and try again.";
}

export function errLaunchNotFound(locale: BotLocale): string {
  return locale === "ru"
    ? "Проект не найден. Проверь slug и попробуй ещё раз."
    : "Project not found. Check the slug and try again.";
}

export function errLaunchGeneric(locale: BotLocale): string {
  return locale === "ru"
    ? "Не удалось получить статус проекта. Попробуй позже."
    : "Could not load project status. Try again later.";
}

export function errLocaleSet(locale: BotLocale): string {
  return locale === "ru"
    ? "Не удалось сохранить язык. Попробуй позже."
    : "Could not save language preference. Try again later.";
}

export function langHelpMessage(locale: BotLocale): string {
  if (locale === "ru") {
    return [
      "Текущий язык можно сменить так:",
      "/lang en — English",
      "/lang ru — русский",
    ].join("\n");
  }
  return [
    "Change language with:",
    "/lang en — English",
    "/lang ru — русский",
  ].join("\n");
}

export function langSetConfirm(selectedLocale: BotLocale): string {
  if (selectedLocale === "ru") {
    return "Язык установлен: русский.";
  }
  return "Language set to English.";
}

export function langInvalid(locale: BotLocale, arg: string): string {
  if (locale === "ru") {
    return `Неизвестный язык «${esc(arg)}». Доступны: en, ru.`;
  }
  return `Unknown language «${esc(arg)}». Supported: en, ru.`;
}

export function previewReadyMessage(
  locale: BotLocale,
  slug: string,
  previewUrl: string,
  telegramMiniAppUrl: string,
  tmaUrl: string,
): string {
  if (locale === "ru") {
    return [
      `Проект <b>${esc(slug)}</b>: локальный сервер подключён, превью доступно.`,
      "",
      `Preview URL: ${renderLink(previewUrl)}`,
      `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
      `TMA URL: ${renderLink(tmaUrl)}`,
    ].join("\n");
  }
  return [
    `Project <b>${esc(slug)}</b>: local server is connected; preview is available.`,
    "",
    `Preview URL: ${renderLink(previewUrl)}`,
    `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
    `TMA URL: ${renderLink(tmaUrl)}`,
  ].join("\n");
}
