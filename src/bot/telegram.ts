// src/bot/telegram.ts
export interface TelegramUpdate {
  updateId: number;
  message?: {
    chat: { id: number };
    from?: { id: number };
    text?: string;
  };
}

const apiUrl = (token: string, method: string) =>
  `https://api.telegram.org/bot${token}/${method}`;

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
    } : undefined,
  }));
}

export async function sendMessage(token: string, chatId: number, html: string, launchUrl?: string): Promise<void> {
  const res = await fetch(apiUrl(token, "sendMessage"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: launchUrl ? { inline_keyboard: [[{ text: "Open Preview", url: launchUrl }]] } : undefined,
    }),
  });
  if (!res.ok) throw new Error(`sendMessage: ${res.status}`);
}

export async function deleteWebhook(token: string): Promise<void> {
  const res = await fetch(apiUrl(token, "deleteWebhook"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ drop_pending_updates: true }),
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
        { command: "launch", description: "Получить текущий preview URL проекта" },
        { command: "help", description: "Показать справку" },
      ],
    }),
  });
  if (!res.ok) throw new Error(`setMyCommands: ${res.status}`);
}
