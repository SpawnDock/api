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
  it("includes TMA and preview links in createdMessage", () => {
    const message = createdMessage(
      "demo-app",
      "npx @spawn-dock/create --token pair_demo demo-app",
      "pair_demo",
      "https://example.com/tma?tgWebAppStartParam=demo-app",
      "https://example.com/preview/demo-app",
      "https://t.me/rustgpt_bot/tma?startapp=demo-app",
    );

    expect(message).toContain("TMA URL:");
    expect(message).toContain("https://example.com/tma?tgWebAppStartParam=demo-app");
    expect(message).toContain("Telegram Link:");
    expect(message).toContain("https://t.me/rustgpt_bot/tma?startapp=demo-app");
    expect(message).toContain("Preview URL:");
    expect(message).toContain("https://example.com/preview/demo-app");
    expect(message).not.toContain("Pairing Token:");
    expect(message).toContain("1. Запусти bootstrap-команду локально:");
    expect(message).toContain("Эту команду можно запускать повторно для этого проекта.");
    expect(message).toContain("2. После bootstrap запусти агента и превью одной командой:");
    expect(message).toContain("pnpm run agent");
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
    expect(message).toContain("pnpm run agent");
  });
});
