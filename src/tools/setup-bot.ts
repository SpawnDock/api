// src/tools/setup-bot.ts
import { v4 as uuidv4 } from "uuid";
import { checkLicense } from "../license/checker.js";
import { updateProjectStatus } from "../supabase/projects.js";
import { storeBotToken, getBotToken } from "../supabase/bot-tokens.js";
import { setupTelegramBot } from "../telegram/bot-setup.js";
import { encrypt, decrypt } from "../utils/crypto.js";
import { ToolError } from "../utils/errors.js";

export interface SetupBotInput {
  user_id: number;
  project_id: string;
  bot_token?: string;
  token_ref?: string;
  webapp_url: string;
  description: string;
}

export interface SetupBotOutput {
  bot_url: string;
  token_ref: string;
}

export async function handleSetupBot(input: SetupBotInput): Promise<SetupBotOutput> {
  await checkLicense(input.user_id);

  if (!input.bot_token && !input.token_ref) {
    throw new ToolError("setup_bot", "Either bot_token or token_ref is required");
  }

  let botToken: string;
  let tokenRef: string;

  if (input.bot_token) {
    const encryptionKey = process.env.ENCRYPTION_KEY;
    if (!encryptionKey) throw new ToolError("setup_bot", "ENCRYPTION_KEY not configured");

    tokenRef = uuidv4();
    const encrypted = encrypt(input.bot_token, encryptionKey);
    await storeBotToken(tokenRef, input.user_id, encrypted);

    botToken = input.bot_token;
  } else {
    tokenRef = input.token_ref!;
    const encrypted = await getBotToken(tokenRef);
    if (!encrypted) throw new ToolError("setup_bot", "Token ref not found");

    const encryptionKey = process.env.ENCRYPTION_KEY!;
    botToken = decrypt(encrypted, encryptionKey);
  }

  const result = await setupTelegramBot(botToken, input.webapp_url, input.description);

  await updateProjectStatus(input.project_id, "bot_configured");

  return {
    bot_url: result.botUrl,
    token_ref: tokenRef,
  };
}
