// src/bot/user-lang.ts
import type { BotLocale, StoreState } from "../types.js";

export const SUPPORTED_BOT_LOCALES: readonly BotLocale[] = ["en", "ru"];

export function detectLocaleFromTelegram(languageCode?: string): BotLocale {
  if (!languageCode) return "en";
  const normalized = languageCode.toLowerCase().split("-")[0]?.trim() ?? "";
  return normalized === "ru" ? "ru" : "en";
}

export function isBotLocale(value: string): value is BotLocale {
  return value === "en" || value === "ru";
}

export function getUserLocale(state: StoreState, telegramUserId: number): BotLocale {
  return state.userLocales[String(telegramUserId)] ?? "en";
}

export function ensureUserLocale(
  state: StoreState,
  telegramUserId: number,
  telegramLanguageCode?: string,
): { state: StoreState; locale: BotLocale; changed: boolean } {
  const key = String(telegramUserId);
  const existing = state.userLocales[key];
  if (existing) {
    return { state, locale: existing, changed: false };
  }
  const locale = detectLocaleFromTelegram(telegramLanguageCode);
  return {
    state: {
      ...state,
      userLocales: { ...state.userLocales, [key]: locale },
    },
    locale,
    changed: true,
  };
}

export function setUserLocaleInState(
  state: StoreState,
  telegramUserId: number,
  locale: BotLocale,
): StoreState {
  return {
    ...state,
    userLocales: { ...state.userLocales, [String(telegramUserId)]: locale },
  };
}
