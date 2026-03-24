// src/bot/telegram.ts
export interface TelegramUpdate {
  updateId: number;
  message?: {
    chat: { id: number };
    from?: { id: number; language_code?: string };
    text?: string;
    date?: number;
  };
}

const apiUrl = (token: string, method: string) =>
  `https://api.telegram.org/bot${token}/${method}`;

type UrlButton = { text: string; url: string };
type WebAppButton = { text: string; web_app: { url: string } };
type InlineKeyboardRow = Array<UrlButton | WebAppButton>;

export interface MessageLinks {
  previewUrl?: string;
  tmaUrl?: string;
  telegramMiniAppUrl?: string;
  /** When set, overrides default English button labels */
  buttonLabels?: {
    openTma: string;
    openPreview: string;
    openTelegramLink: string;
  };
}

export async function getUpdates(token: string, offset: number, timeout: number): Promise<TelegramUpdate[]> {
  const res = await fetch(apiUrl(token, "getUpdates"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ allowed_updates: ["message"], offset, timeout }),
  });
  if (!res.ok) throw new Error(`getUpdates: ${res.status}`);
  const data = (await res.json()) as any;
  if (!data.result || !Array.isArray(data.result)) return [];
  return data.result.map((item: any) => ({
    updateId: item.update_id,
    message: item.message?.chat?.id != null ? {
      chat: { id: item.message.chat.id },
      from: item.message.from?.id != null ? {
        id: item.message.from.id,
        language_code: typeof item.message.from.language_code === "string"
          ? item.message.from.language_code
          : undefined,
      } : undefined,
      text: typeof item.message.text === "string" ? item.message.text : undefined,
      date: typeof item.message.date === "number" ? item.message.date : undefined,
    } : undefined,
  }));
}

function isPublicUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return hostname !== "localhost" && hostname !== "127.0.0.1" && !hostname.startsWith("192.168.");
  } catch {
    return false;
  }
}

function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

export async function sendMessage(token: string, chatId: number, html: string, links: MessageLinks = {}): Promise<void> {
  const tmaUrl = links.tmaUrl && isPublicUrl(links.tmaUrl) && isHttpsUrl(links.tmaUrl) ? links.tmaUrl : undefined;
  const previewUrl = links.previewUrl && isPublicUrl(links.previewUrl) ? links.previewUrl : undefined;
  const telegramMiniAppUrl = links.telegramMiniAppUrl && isPublicUrl(links.telegramMiniAppUrl)
    ? links.telegramMiniAppUrl
    : undefined;
  const inlineKeyboard: InlineKeyboardRow[] = [];

  const labels = links.buttonLabels ?? {
    openTma: "Open TMA",
    openPreview: "Open Preview",
    openTelegramLink: "Open Telegram Link",
  };

  if (tmaUrl) {
    inlineKeyboard.push([{ text: labels.openTma, web_app: { url: tmaUrl } }]);
  }

  if (previewUrl) {
    inlineKeyboard.push([{ text: labels.openPreview, url: previewUrl }]);
  }

  if (telegramMiniAppUrl) {
    inlineKeyboard.push([{ text: labels.openTelegramLink, url: telegramMiniAppUrl }]);
  }

  const res = await fetch(apiUrl(token, "sendMessage"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: inlineKeyboard.length > 0 ? { inline_keyboard: inlineKeyboard } : undefined,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`sendMessage: ${res.status} ${body}`);
  }
}

export async function deleteWebhook(token: string): Promise<void> {
  const res = await fetch(apiUrl(token, "deleteWebhook"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ drop_pending_updates: false }),
  });
  if (!res.ok) throw new Error(`deleteWebhook: ${res.status}`);
}

export async function setMyName(token: string, name: string): Promise<void> {
  const res = await fetch(apiUrl(token, "setMyName"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`setMyName: ${res.status} ${body}`);
  }
}

export async function setMyDescription(token: string, description: string): Promise<void> {
  const res = await fetch(apiUrl(token, "setMyDescription"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ description }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`setMyDescription: ${res.status} ${body}`);
  }
}

export async function setMyShortDescription(token: string, short_description: string): Promise<void> {
  const res = await fetch(apiUrl(token, "setMyShortDescription"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ short_description }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`setMyShortDescription: ${res.status} ${body}`);
  }
}

export async function setMyProfilePhoto(token: string, photoPath: string): Promise<void> {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const photoBuffer = fs.readFileSync(photoPath);
  const fileName = path.basename(photoPath);

  const boundary = `----BrandingUpload${Date.now()}`;
  const parts: Buffer[] = [];

  // photo field: InputProfilePhotoStatic JSON referencing the attached file
  const photoJson = JSON.stringify({ type: "static", photo: "attach://profile_photo" });
  parts.push(Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="photo"\r\n\r\n${photoJson}\r\n`,
    "utf-8",
  ));

  // profile_photo field: the actual image file
  parts.push(Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="profile_photo"; filename="${fileName}"\r\nContent-Type: image/png\r\n\r\n`,
    "utf-8",
  ));
  parts.push(photoBuffer);
  parts.push(Buffer.from("\r\n", "utf-8"));

  parts.push(Buffer.from(`--${boundary}--\r\n`, "utf-8"));

  const body = Buffer.concat(parts);

  const res = await fetch(apiUrl(token, "setMyProfilePhoto"), {
    method: "POST",
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    body,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`setMyProfilePhoto: ${res.status} ${text}`);
  }
}

export async function setMyCommands(token: string): Promise<void> {
  // BotCommand.command: 1–32 chars, lowercase a-z, digits, underscores only (Telegram Bot API).
  const res = await fetch(apiUrl(token, "setMyCommands"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      commands: [
        { command: "new", description: "Create project and get workspace link" },
        { command: "launch", description: "Get TMA and preview links for a project" },
        { command: "gettoken", description: "Shared API token for MCP and dev tunnel" },
        { command: "lang", description: "Set language (en or ru)" },
        { command: "help", description: "Show help" },
      ],
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`setMyCommands: ${res.status}${detail ? ` ${detail}` : ""}`);
  }
}
