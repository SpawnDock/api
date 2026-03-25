import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendMessage, setMyCommands } from "../bot/telegram.js";

describe("sendMessage", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("serializes Open TMA and Open Preview buttons", async () => {
    await sendMessage("token", 42, "hello", {
      tmaUrl: "https://example.com/tma?tgWebAppStartParam=demo-app",
      previewUrl: "https://example.com/preview/demo-app",
      telegramMiniAppUrl: "https://t.me/rustgpt_bot/tma?startapp=demo-app",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(requestInit.body)) as {
      reply_markup?: {
        inline_keyboard: Array<Array<Record<string, unknown>>>;
      };
    };

    expect(body.reply_markup?.inline_keyboard).toEqual([
      [{ text: "Open TMA", web_app: { url: "https://example.com/tma?tgWebAppStartParam=demo-app" } }],
      [{ text: "Open Preview", url: "https://example.com/preview/demo-app" }],
      [{ text: "Open Telegram Link", url: "https://t.me/rustgpt_bot/tma?startapp=demo-app" }],
    ]);
  });

  it("omits buttons for non-public URLs", async () => {
    await sendMessage("token", 42, "hello", {
      tmaUrl: "http://localhost:3000/tma?tgWebAppStartParam=demo-app",
      previewUrl: "http://127.0.0.1:3000/preview/demo-app",
      telegramMiniAppUrl: "http://localhost:3000",
    });

    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(requestInit.body)) as { reply_markup?: unknown };

    expect(body.reply_markup).toBeUndefined();
  });
});

describe("setMyCommands", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("registers gettoken in lowercase (Telegram BotCommand rules)", async () => {
    await setMyCommands("test-token");
    const requestInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(requestInit.body)) as { commands: Array<{ command: string }> };
    for (const cmd of body.commands) {
      expect(cmd.command).toMatch(/^[a-z0-9_]+$/);
    }
    const commandNames = body.commands.map((c) => c.command);
    expect(commandNames).toContain("gettoken");
    expect(commandNames).not.toContain("lang");
  });
});
