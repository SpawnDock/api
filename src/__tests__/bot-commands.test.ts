// src/__tests__/bot-commands.test.ts
import { describe, it, expect } from "vitest";
import { createdMessage, launchMessage, parseCommand } from "../bot/commands.js";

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
  it("returns unknown for random text", () => {
    expect(parseCommand("hello").tag).toBe("unknown");
  });
});

describe("bot messages", () => {
  it("createdMessage has bootstrap and npm run agent only (no preview links yet)", () => {
    const message = createdMessage(
      "demo-app",
      "npx @spawn-dock/create --token pair_demo demo-app",
    );

    expect(message).not.toContain("Preview URL:");
    expect(message).not.toContain("Telegram Link:");
    expect(message).not.toContain("TMA URL:");
    expect(message).not.toContain("Ссылки:");
    expect(message).not.toContain("Pairing Token:");
    expect(message).toContain("1. Запусти bootstrap-команду локально:");
    expect(message).toContain("Эту команду можно запускать повторно для этого проекта.");
    expect(message).toContain("2. После bootstrap запусти агента и превью одной командой:");
    expect(message).toContain("<code>npm run agent</code>");
    expect(message).not.toContain("pnpm");
  });

  it("includes TMA and preview links in launchMessage", () => {
    const message = launchMessage(
      "demo-app",
      "connected",
      "https://example.com/tma?tgWebAppStartParam=demo-app",
      "https://example.com/preview/demo-app",
      "https://t.me/rustgpt_bot/tma?startapp=demo-app",
    );

    expect(message).toContain("TMA URL:");
    expect(message).toContain("Telegram Link:");
    expect(message).toContain("Preview URL:");
    expect(message).toContain("Tunnel Status:");
    expect(message).toContain("<code>npm run agent</code>");
  });
});
