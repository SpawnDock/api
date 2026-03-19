// src/bot/commands.ts
export type BotCommand =
  | { tag: "start" }
  | { tag: "help" }
  | { tag: "new"; title: string }
  | { tag: "launch"; slug: string }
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
    return slug ? { tag: "launch", slug } : { tag: "unknown", input: text };
  }
  return { tag: "unknown", input: text };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function welcomeMessage(): string {
  return [
    "SpawnDock bot готов.",
    "",
    "Команды:",
    "/new &lt;название проекта&gt; — создать TMA и получить bootstrap-команду",
    "/launch &lt;slug&gt; — получить текущий preview URL проекта",
    "/help — показать справку",
  ].join("\n");
}

export function unknownMessage(): string {
  return "Не понял команду.\n\nИспользуй /new &lt;название проекта&gt; или /help.";
}

export function createdMessage(slug: string, bootstrapCmd: string, pairingToken: string, launchUrl: string): string {
  return [
    `Проект <b>${esc(slug)}</b> создан.`,
    "",
    "Запусти bootstrap-команду локально:",
    `<code>${esc(bootstrapCmd)}</code>`,
    "",
    "После bootstrap выполни в проекте:",
    "<code>npm run dev</code>",
    "",
    `Pairing token: <code>${esc(pairingToken)}</code>`,
    `Preview URL: <code>${esc(launchUrl)}</code>`,
    "",
    "MCP API Key будет выдан при claim через CLI.",
  ].join("\n");
}

export function launchMessage(slug: string, launchUrl: string): string {
  return [
    `Проект <b>${esc(slug)}</b>.`,
    "",
    `Текущий preview URL: <code>${esc(launchUrl)}</code>`,
    "",
    "Если preview офлайн, подними локально проект командой <code>npm run dev</code>.",
  ].join("\n");
}
