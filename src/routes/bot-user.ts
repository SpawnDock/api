// src/routes/bot-user.ts
import { Router, type RequestHandler } from "express";
import type { BotLocale, Runtime } from "../types.js";
import { saveState } from "../store.js";
import { isAuthorizedBotRequest } from "./bot-auth.js";
import { ensureUserLocale, isBotLocale, setUserLocaleInState } from "../bot/user-locale-state.js";

export function botUserRoutes(runtime: Runtime, stateFilePath: string): Router {
  const router = Router();

  const handleSync: RequestHandler = (req, res) => {
    if (!isAuthorizedBotRequest(req.headers)) {
      res.status(401).json({ error: "bot_unauthorized" });
      return;
    }

    const { ownerTelegramId, telegramLanguageCode } = req.body ?? {};
    if (typeof ownerTelegramId !== "number" || !Number.isFinite(ownerTelegramId)) {
      res.status(400).json({ error: "ownerTelegramId is required" });
      return;
    }

    const telegramLang =
      typeof telegramLanguageCode === "string" && telegramLanguageCode.length > 0
        ? telegramLanguageCode
        : undefined;

    const result = ensureUserLocale(runtime.state, ownerTelegramId, telegramLang);
    if (result.changed) {
      runtime.state = result.state;
      saveState(stateFilePath, runtime.state);
    }

    res.json({ locale: result.locale });
  };

  const handleSet: RequestHandler = (req, res) => {
    if (!isAuthorizedBotRequest(req.headers)) {
      res.status(401).json({ error: "bot_unauthorized" });
      return;
    }

    const { ownerTelegramId, locale } = req.body ?? {};
    if (typeof ownerTelegramId !== "number" || !Number.isFinite(ownerTelegramId)) {
      res.status(400).json({ error: "ownerTelegramId is required" });
      return;
    }

    if (typeof locale !== "string" || !isBotLocale(locale)) {
      res.status(400).json({ error: "locale must be en or ru" });
      return;
    }

    runtime.state = setUserLocaleInState(runtime.state, ownerTelegramId, locale as BotLocale);
    saveState(stateFilePath, runtime.state);

    res.json({ locale });
  };

  router.post("/api/bot/user-locale/sync", handleSync);
  router.post("/api/bot/user-locale/set", handleSet);

  return router;
}
