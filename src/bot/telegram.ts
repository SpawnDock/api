// src/bot/telegram.ts
export interface TelegramUpdate {
  updateId: number;
  message?: {
    chat: { id: number };
    from?: { id: number };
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
      from: item.message.from?.id != null ? { id: item.message.from.id } : undefined,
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

  if (tmaUrl) {
    inlineKeyboard.push([{ text: "Open TMA", web_app: { url: tmaUrl } }]);
  }

  if (previewUrl) {
    inlineKeyboard.push([{ text: "Open Preview", url: previewUrl }]);
  }

  if (telegramMiniAppUrl) {
    inlineKeyboard.push([{ text: "Open Telegram Link", url: telegramMiniAppUrl }]);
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

export async function setMyCommands(token: string): Promise<void> {
  const res = await fetch(apiUrl(token, "setMyCommands"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      commands: [
        { command: "new", description: "Создать TMA и получить bootstrap-команду" },
        { command: "launch", description: "Получить TMA и preview ссылки проекта" },
        { command: "help", description: "Показать справку" },
      ],
    }),
  });
  if (!res.ok) throw new Error(`setMyCommands: ${res.status}`);
}
