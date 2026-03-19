// src/__tests__/bot-commands.test.ts
import { describe, it, expect } from "vitest";
import { parseCommand } from "../bot/commands.js";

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
    expect(parseCommand("/launch").tag).toBe("unknown");
  });
  it("returns unknown for random text", () => {
    expect(parseCommand("hello").tag).toBe("unknown");
  });
});
