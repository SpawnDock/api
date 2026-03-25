// src/bot/commands.ts
export type BotCommand =
  | { tag: "start" }
  | { tag: "help" }
  | { tag: "new"; title: string }
  | { tag: "launch"; slug: string }
  | { tag: "launch-missing" }
  | { tag: "get-token" }
  | { tag: "unknown"; input: string };

/** Strip @bot_username suffix Telegram appends to commands (e.g. /getToken@MyBot). */
export function normalizeTelegramCommandText(raw: string): string {
  const text = raw.trim().replace(/\s+/g, " ");
  if (!text.startsWith("/")) return text;
  const sp = text.indexOf(" ");
  const head = sp === -1 ? text : text.slice(0, sp);
  const tail = sp === -1 ? "" : text.slice(sp + 1).trim();
  const at = head.indexOf("@");
  const cmd = at === -1 ? head : head.slice(0, at);
  return tail.length > 0 ? `${cmd} ${tail}` : cmd;
}

export function parseCommand(input: string): BotCommand {
  const text = normalizeTelegramCommandText(input);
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
  const firstToken = (text.split(/\s+/)[0] ?? "").toLowerCase();
  if (firstToken === "/gettoken") {
    return { tag: "get-token" };
  }
  return { tag: "unknown", input: text };
}

export {
  welcomeMessage,
  unknownMessage,
  createdMessage,
  launchMessage,
  launchUsageMessage,
} from "./i18n.js";
