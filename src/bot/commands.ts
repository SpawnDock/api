// src/bot/commands.ts
import type { BotLocale } from "../types.js";
import { isBotLocale } from "./user-lang.js";

export type BotCommand =
  | { tag: "start" }
  | { tag: "help" }
  | { tag: "new"; title: string }
  | { tag: "launch"; slug: string }
  | { tag: "launch-missing" }
  | { tag: "lang-help" }
  | { tag: "lang-set"; locale: BotLocale }
  | { tag: "lang-invalid"; arg: string }
  | { tag: "get-token" }
  | { tag: "unknown"; input: string };

export function parseCommand(input: string): BotCommand {
  const text = input.trim().replace(/\s+/g, " ");
  if (text === "/start") return { tag: "start" };
  if (text === "/help") return { tag: "help" };
  if (text.startsWith("/lang")) {
    const rest = text.slice(5).trim().toLowerCase();
    if (!rest) return { tag: "lang-help" };
    if (isBotLocale(rest)) return { tag: "lang-set", locale: rest };
    return { tag: "lang-invalid", arg: rest };
  }
  if (text.startsWith("/new")) {
    const title = text.slice(4).trim();
    return { tag: "new", title: title || "SpawnDock App" };
  }
  if (text.startsWith("/launch")) {
    const slug = text.slice(7).trim();
    return slug ? { tag: "launch", slug } : { tag: "launch-missing" };
  }
  if (text === "/getToken" || text === "/gettoken") {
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
