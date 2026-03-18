// src/telegram/__tests__/bot-setup.test.ts
import { describe, it, expect, vi } from "vitest";
import { buildSetMenuButtonPayload, buildSetWebhookPayload } from "../bot-setup.js";

describe("bot-setup", () => {
  it("builds setChatMenuButton payload", () => {
    const payload = buildSetMenuButtonPayload("https://app.pages.dev", "Open App");
    expect(payload).toEqual({
      menu_button: {
        type: "web_app",
        text: "Open App",
        web_app: { url: "https://app.pages.dev" },
      },
    });
  });

  it("builds setWebhook payload (empty — just removes old webhook)", () => {
    const payload = buildSetWebhookPayload("");
    expect(payload).toEqual({ url: "" });
  });
});
