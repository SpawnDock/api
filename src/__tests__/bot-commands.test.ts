// src/__tests__/bot-commands.test.ts
import { describe, it, expect } from "vitest";
import { createdMessage, launchMessage, normalizeTelegramCommandText, parseCommand } from "../bot/commands.js";
import { previewReadyMessage } from "../bot/i18n.js";

describe("parseCommand", () => {
  it("parses /start", () => {
    expect(parseCommand("/start")).toEqual({ tag: "start" });
  });
  it("parses /help", () => {
    expect(parseCommand("/help")).toEqual({ tag: "help" });
  });
  it("parses /new with title", () => {
    expect(parseCommand("/new My App")).toEqual({ tag: "new", title: "My App" });
  });
  it("parses /new without title", () => {
    expect(parseCommand("/new")).toEqual({ tag: "new", title: "SpawnDock App" });
  });
  it("parses /launch with slug", () => {
    expect(parseCommand("/launch my-app")).toEqual({ tag: "launch", slug: "my-app" });
  });
  it("rejects /launch without slug", () => {
    expect(parseCommand("/launch").tag).toBe("launch-missing");
  });
  it("parses /lang without arg as lang-help", () => {
    expect(parseCommand("/lang")).toEqual({ tag: "lang-help" });
  });
  it("parses /lang en", () => {
    expect(parseCommand("/lang en")).toEqual({ tag: "lang-set", locale: "en" });
  });
  it("parses /lang ru", () => {
    expect(parseCommand("/lang ru")).toEqual({ tag: "lang-set", locale: "ru" });
  });
  it("parses unknown /lang code as lang-invalid", () => {
    expect(parseCommand("/lang de")).toEqual({ tag: "lang-invalid", arg: "de" });
  });
  it("parses /getToken", () => {
    expect(parseCommand("/getToken")).toEqual({ tag: "get-token" });
  });
  it("parses /getToken with Telegram @bot suffix", () => {
    expect(parseCommand("/getToken@TMASpawnerBot")).toEqual({ tag: "get-token" });
  });
  it("normalizes command @ suffix and preserves args for /new", () => {
    expect(normalizeTelegramCommandText("/new My App@nope")).toBe("/new My App@nope");
    expect(normalizeTelegramCommandText("/new@bot Title")).toBe("/new Title");
  });
  it("returns unknown for random text", () => {
    expect(parseCommand("hello").tag).toBe("unknown");
  });
});

describe("bot messages", () => {
  it("createdMessage (ru) includes bootstrap steps and links", () => {
    const message = createdMessage(
      "ru",
      "demo-app",
      "npx @spawn-dock/create --token pair_demo",
      "https://spawn-dock.example/preview/demo-app",
      "https://t.me/TMASpawnerBot/tma?startapp=demo-app",
    );

    expect(message).toContain("Проект demo-app создан.");
    expect(message).toContain("1. Запусти bootstrap-команду локально:");
    expect(message).toContain("npx @spawn-dock/create --token pair_demo");
    expect(message).toContain("Эту команду можно запускать повторно для этого проекта.");
    expect(message).toContain("2. После bootstrap запусти:");
    expect(message).toContain("pnpm run dev");
    expect(message).toContain("Preview URL:");
    expect(message).toContain("Telegram Link:");
    expect(message).not.toContain("TMA URL:");
  });

  it("createdMessage (en) uses English bootstrap copy", () => {
    const message = createdMessage(
      "en",
      "demo-app",
      "npx @spawn-dock/create --token pair_demo",
      "https://spawn-dock.example/preview/demo-app",
      "https://t.me/TMASpawnerBot/tma?startapp=demo-app",
    );

    expect(message).toContain("Project demo-app created.");
    expect(message).toContain("1. Run the bootstrap command locally:");
    expect(message).toContain("npx @spawn-dock/create --token pair_demo");
    expect(message).toContain("2. After bootstrap, run:");
    expect(message).toContain("pnpm run dev");
  });

  it("includes preview and telegram links in launchMessage without TMA URL", () => {
    const message = launchMessage(
      "en",
      "demo-app",
      "connected",
      "https://example.com/preview/demo-app",
      "https://t.me/rustgpt_bot/tma?startapp=demo-app",
    );

    expect(message).not.toContain("TMA URL:");
    expect(message).toContain("Telegram Link:");
    expect(message).toContain("Preview URL:");
    expect(message).toContain("Tunnel status:");
    expect(message).toContain("<code>npm run agent</code>");
  });

  it("previewReadyMessage omits TMA URL", () => {
    const message = previewReadyMessage(
      "ru",
      "demo-app",
      "https://example.com/preview/demo-app",
      "https://t.me/rustgpt_bot/tma?startapp=demo-app",
    );

    expect(message).toContain("Preview URL:");
    expect(message).toContain("Telegram Link:");
    expect(message).not.toContain("TMA URL:");
  });
});
