// src/bot/polling.ts
import type { BotLocale } from "../types.js";
import { readBotConfig } from "./config.js";
import { getUpdates, sendMessage, deleteWebhook, setMyCommands, type TelegramUpdate } from "./telegram.js";
import {
  parseCommand,
  welcomeMessage,
  unknownMessage,
  createdMessage,
  launchMessage,
  launchUsageMessage,
} from "./commands.js";
import {
  ackCheckingLaunch,
  ackCreatingProject,
  errCreateProject,
  errLaunchGeneric,
  errLocaleSet,
  errLaunchNotFound,
  langHelpMessage,
  langInvalid,
  langSetConfirm,
  linkButtonLabels,
  getTokenMessage,
} from "./i18n.js";
import { buildGatewayMiniAppUrl, buildTelegramMiniAppUrl } from "./links.js";

async function createProjectViaApi(
  controlPlaneUrl: string,
  botSecret: string,
  ownerTelegramId: number,
  title: string,
) {
  const res = await fetch(`${controlPlaneUrl}/api/projects`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-spawndock-bot-secret": botSecret,
    },
    body: JSON.stringify({ title, ownerTelegramId }),
  });
  if (!res.ok) throw new Error(`Create project failed: ${res.status}`);
  return (await res.json()) as any;
}

async function getLaunchInfo(controlPlaneUrl: string, botSecret: string, ownerTelegramId: number, slug: string) {
  const url = new URL(`${controlPlaneUrl}/api/projects/${slug}/launch-url`);
  url.searchParams.set("ownerTelegramId", String(ownerTelegramId));
  const res = await fetch(url, {
    headers: {
      "x-spawndock-bot-secret": botSecret,
    },
  });
  if (!res.ok) throw new Error(`Launch info failed: ${res.status}`);
  return (await res.json()) as any;
}

async function syncUserLocale(
  controlPlaneUrl: string,
  botSecret: string,
  ownerTelegramId: number,
  telegramLanguageCode?: string,
): Promise<BotLocale> {
  const res = await fetch(`${controlPlaneUrl}/api/bot/user-locale/sync`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-spawndock-bot-secret": botSecret,
    },
    body: JSON.stringify({ ownerTelegramId, telegramLanguageCode }),
  });
  if (!res.ok) throw new Error(`Locale sync failed: ${res.status}`);
  const data = (await res.json()) as { locale: BotLocale };
  return data.locale;
}

async function setUserLocale(
  controlPlaneUrl: string,
  botSecret: string,
  ownerTelegramId: number,
  locale: BotLocale,
): Promise<BotLocale> {
  const res = await fetch(`${controlPlaneUrl}/api/bot/user-locale/set`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-spawndock-bot-secret": botSecret,
    },
    body: JSON.stringify({ ownerTelegramId, locale }),
  });
  if (!res.ok) throw new Error(`Locale set failed: ${res.status}`);
  const data = (await res.json()) as { locale: BotLocale };
  return data.locale;
}

async function resolveLocale(
  cfg: ReturnType<typeof readBotConfig>,
  from: { id: number; language_code?: string },
): Promise<BotLocale> {
  try {
    return await syncUserLocale(cfg.controlPlaneUrl, cfg.controlPlaneBotSecret, from.id, from.language_code);
  } catch {
    return "en";
  }
}

async function processUpdate(cfg: ReturnType<typeof readBotConfig>, update: TelegramUpdate): Promise<void> {
  const msg = update.message;
  if (!msg?.text || !msg.from) return;

  const cmd = parseCommand(msg.text);

  if (cmd.tag === "lang-set") {
    let selected: BotLocale;
    try {
      selected = await setUserLocale(cfg.controlPlaneUrl, cfg.controlPlaneBotSecret, msg.from.id, cmd.locale);
    } catch {
      const locale = await resolveLocale(cfg, msg.from);
      await sendMessage(cfg.telegramBotToken, msg.chat.id, errLocaleSet(locale));
      return;
    }
    await sendMessage(cfg.telegramBotToken, msg.chat.id, langSetConfirm(selected));
    return;
  }

  const locale = await resolveLocale(cfg, msg.from);

  if (cmd.tag === "lang-help") {
    await sendMessage(cfg.telegramBotToken, msg.chat.id, langHelpMessage(locale));
    return;
  }

  if (cmd.tag === "lang-invalid") {
    await sendMessage(cfg.telegramBotToken, msg.chat.id, langInvalid(locale, cmd.arg));
    return;
  }

  if (cmd.tag === "start" || cmd.tag === "help") {
    await sendMessage(cfg.telegramBotToken, msg.chat.id, welcomeMessage(locale));
    return;
  }

  if (cmd.tag === "get-token") {
    await sendMessage(cfg.telegramBotToken, msg.chat.id, getTokenMessage(locale, cfg.apiToken));
    return;
  }

  if (cmd.tag === "new") {
    let data: any;
    const ackTimeout = scheduleAcknowledgement(cfg, msg.chat.id, ackCreatingProject(locale));
    try {
      data = await createProjectViaApi(cfg.controlPlaneUrl, cfg.controlPlaneBotSecret, msg.from.id, cmd.title);
    } catch (err: any) {
      clearTimeout(ackTimeout);
      await sendMessage(cfg.telegramBotToken, msg.chat.id, errCreateProject(locale));
      return;
    }
    clearTimeout(ackTimeout);
    const slug = data.project.slug;
    const token = data.pairingToken.token;
    const bootstrapCmd = `npx @spawn-dock/create --token ${token}`;
    const previewUrl = data.launchUrl;
    const tmaUrl = buildGatewayMiniAppUrl(previewUrl, slug);
    const telegramMiniAppUrl = buildTelegramMiniAppUrl(cfg.telegramBotUsername, cfg.telegramMiniAppShortName, slug);
    await sendMessage(
      cfg.telegramBotToken,
      msg.chat.id,
      createdMessage(locale, slug, bootstrapCmd, previewUrl, telegramMiniAppUrl, tmaUrl),
    );
    return;
  }

  if (cmd.tag === "launch-missing") {
    await sendMessage(cfg.telegramBotToken, msg.chat.id, launchUsageMessage(locale));
    return;
  }

  if (cmd.tag === "launch") {
    let data: any;
    const ackTimeout = scheduleAcknowledgement(cfg, msg.chat.id, ackCheckingLaunch(locale));
    try {
      data = await getLaunchInfo(cfg.controlPlaneUrl, cfg.controlPlaneBotSecret, msg.from.id, cmd.slug);
    } catch (err: any) {
      clearTimeout(ackTimeout);
      if (String(err.message).includes("404")) {
        await sendMessage(cfg.telegramBotToken, msg.chat.id, errLaunchNotFound(locale));
        return;
      }
      await sendMessage(cfg.telegramBotToken, msg.chat.id, errLaunchGeneric(locale));
      return;
    }
    clearTimeout(ackTimeout);
    const previewUrl = data.launchUrl;
    const tmaUrl = buildGatewayMiniAppUrl(previewUrl, cmd.slug);
    const telegramMiniAppUrl = buildTelegramMiniAppUrl(cfg.telegramBotUsername, cfg.telegramMiniAppShortName, cmd.slug);
    const buttons = linkButtonLabels(locale);
    await sendMessage(
      cfg.telegramBotToken,
      msg.chat.id,
      launchMessage(locale, cmd.slug, data.status, tmaUrl, previewUrl, telegramMiniAppUrl),
      { tmaUrl, previewUrl, telegramMiniAppUrl, buttonLabels: buttons },
    );
    return;
  }

  await sendMessage(cfg.telegramBotToken, msg.chat.id, unknownMessage(locale));
}

function scheduleAcknowledgement(
  cfg: ReturnType<typeof readBotConfig>,
  chatId: number,
  message: string,
): NodeJS.Timeout {
  return setTimeout(() => {
    void sendMessage(cfg.telegramBotToken, chatId, message).catch(() => {});
  }, 4000);
}

async function getLatestOffset(token: string): Promise<number> {
  const res = await fetch(
    `https://api.telegram.org/bot${token}/getUpdates?limit=1&offset=-1&timeout=0`,
  );
  if (!res.ok) return 0;
  const data = (await res.json()) as any;
  const updates = data.result as any[];
  if (!updates || updates.length === 0) return 0;
  return updates[updates.length - 1].update_id + 1;
}

async function main(): Promise<void> {
  const cfg = readBotConfig();
  await deleteWebhook(cfg.telegramBotToken);
  try {
    await setMyCommands(cfg.telegramBotToken);
  } catch (err: any) {
    // Do not exit: polling and typed commands still work; menu may stay stale until Telegram API succeeds.
    console.error(`setMyCommands failed (menu may be stale): ${err?.message ?? err}`);
  }

  const startOffset = await getLatestOffset(cfg.telegramBotToken);
  console.log(`SpawnDock bot polling started against ${cfg.controlPlaneUrl} (offset=${startOffset})`);

  let offset = startOffset;
  while (true) {
    try {
      const updates = await getUpdates(cfg.telegramBotToken, offset > 0 ? offset + 1 : 0, cfg.pollingTimeout);
      if (updates.length > 0) console.log(`Received ${updates.length} update(s)`);
      for (const update of updates) {
        console.log(`Update ${update.updateId}: "${update.message?.text ?? "(no text)"}" from ${update.message?.from?.id ?? "?"}`);
        try {
          await processUpdate(cfg, update);
        } catch (err: any) {
          console.error(`Error processing update ${update.updateId}: ${err.message}`);
        }
        offset = update.updateId;
      }
    } catch (err: any) {
      console.error(`Polling error: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

main().catch((err) => {
  console.error(`Bot fatal error: ${err.message}`);
  process.exit(1);
});
