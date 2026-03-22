// src/bot/commands.ts
export type BotCommand =
  | { tag: "start" }
  | { tag: "help" }
  | { tag: "new"; title: string }
  | { tag: "launch"; slug: string }
  | { tag: "launch-missing" }
  | { tag: "unknown"; input: string };

export function parseCommand(input: string): BotCommand {
  const text = input.trim().replace(/\s+/g, " ");
  if (text === "/start") return { tag: "start" };
  if (text === "/help") return { tag: "help" };
  if (text.startsWith("/new")) {
    const title = text.slice(4).trim();
    return { tag: "new", title: title || "SpawnDock App" };
  }
  if (text.startsWith("/launch")) {
    const slug = text.slice(7).trim();
    return slug ? { tag: "launch", slug } : { tag: "launch-missing" };
  }
  return { tag: "unknown", input: text };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => s
  .replace(/&/g, "&amp;")
  .replace(/"/g, "&quot;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;");

function renderLink(url: string): string {
  return `<a href="${escAttr(url)}">${esc(url)}</a>`;
}

export function welcomeMessage(): string {
  return [
    "SpawnDock bot готов.",
    "",
    "Команды:",
    "/new &lt;название проекта&gt; — создать TMA и получить bootstrap-команду",
    "/launch &lt;slug&gt; — получить TMA и preview ссылки проекта",
    "/help — показать справку",
  ].join("\n");
}

export function unknownMessage(): string {
  return "Не понял команду.\n\nИспользуй /new &lt;название проекта&gt; или /help.";
}

export function launchUsageMessage(): string {
  return "Используй /launch &lt;slug&gt;, чтобы получить preview URL и текущий статус туннеля.";
}

export function createdMessage(
  slug: string,
  bootstrapCmd: string,
  pairingToken: string,
  tmaUrl: string,
  previewUrl: string,
  telegramMiniAppUrl: string,
): string {
  return [
    `Проект <b>${esc(slug)}</b> создан.`,
    "",
    "Запусти bootstrap-команду локально (токен действует 30 минут):",
    `<code>${esc(bootstrapCmd)}</code>`,
    `Pairing Token: <code>${esc(pairingToken)}</code>`,
    "",
    "После bootstrap запусти:",
    "<code>npm run dev</code>",
    "",
    `TMA URL: ${renderLink(tmaUrl)}`,
    `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
    `Preview URL: ${renderLink(previewUrl)}`,
  ].join("\n");
}

export function launchMessage(
  slug: string,
  status: "connected" | "offline",
  tmaUrl: string,
  previewUrl: string,
  telegramMiniAppUrl: string,
): string {
  return [
    `Проект <b>${esc(slug)}</b>.`,
    "",
    `Tunnel Status: <b>${esc(status)}</b>`,
    `TMA URL: ${renderLink(tmaUrl)}`,
    `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
    `Preview URL: ${renderLink(previewUrl)}`,
    "",
    "Если preview офлайн, подними локально проект командой <code>npm run dev</code>.",
  ].join("\n");
}
