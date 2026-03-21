// src/bot/polling.ts
import { readBotConfig } from "./config.js";
import { getUpdates, sendMessage, deleteWebhook, setMyCommands, type TelegramUpdate } from "./telegram.js";
import { parseCommand, welcomeMessage, unknownMessage, createdMessage, launchMessage } from "./commands.js";

async function createProjectViaApi(controlPlaneUrl: string, ownerTelegramId: number, title: string) {
  const res = await fetch(`${controlPlaneUrl}/api/projects`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title, ownerTelegramId }),
  });
  if (!res.ok) throw new Error(`Create project failed: ${res.status}`);
  return (await res.json()) as any;
}

async function getLaunchInfo(controlPlaneUrl: string, slug: string) {
  const res = await fetch(`${controlPlaneUrl}/api/projects/${slug}/launch-url`);
  if (!res.ok) throw new Error(`Launch info failed: ${res.status}`);
  return (await res.json()) as any;
}

const STALE_MESSAGE_TTL_SECONDS = 5 * 60;

async function processUpdate(cfg: ReturnType<typeof readBotConfig>, update: TelegramUpdate): Promise<void> {
  const msg = update.message;
  if (!msg?.text || !msg.from) return;

  if (msg.date && Date.now() / 1000 - msg.date > STALE_MESSAGE_TTL_SECONDS) return;

  const cmd = parseCommand(msg.text);

  if (cmd.tag === "start" || cmd.tag === "help") {
    await sendMessage(cfg.telegramBotToken, msg.chat.id, welcomeMessage());
    return;
  }

  if (cmd.tag === "new") {
    let data: any;
    try {
      data = await createProjectViaApi(cfg.controlPlaneUrl, msg.from.id, cmd.title);
    } catch (err: any) {
      await sendMessage(cfg.telegramBotToken, msg.chat.id,
        "Не удалось создать проект. Убедись, что сервер запущен, и попробуй ещё раз.");
      return;
    }
    const slug = data.project.slug;
    const token = data.pairingToken.token;
    const launchUrl = data.launchUrl;
    const bootstrapCmd = `npx @spawn-dock/create --token ${token} --control-plane-url ${cfg.controlPlaneUrl} ${slug}`;
    // NOTE: Do NOT auto-claim the token here. The CLI bootstrap will claim it
    // and receive the deviceSecret + mcpApiKey. The bot just shows the pairing token.
    await sendMessage(cfg.telegramBotToken, msg.chat.id, createdMessage(slug, bootstrapCmd, token, launchUrl), launchUrl);
    return;
  }

  if (cmd.tag === "launch") {
    const data = await getLaunchInfo(cfg.controlPlaneUrl, cmd.slug);
    await sendMessage(cfg.telegramBotToken, msg.chat.id, launchMessage(cmd.slug, data.launchUrl), data.launchUrl);
    return;
  }

  await sendMessage(cfg.telegramBotToken, msg.chat.id, unknownMessage());
}

async function main(): Promise<void> {
  const cfg = readBotConfig();
  await deleteWebhook(cfg.telegramBotToken);
  await setMyCommands(cfg.telegramBotToken);
  console.log(`SpawnDock bot polling started against ${cfg.controlPlaneUrl}`);

  let offset = 0;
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
