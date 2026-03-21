import { describe, expect, it } from "vitest";
import { buildGatewayMiniAppUrl, buildTelegramMiniAppUrl } from "../bot/links.js";

describe("buildTelegramMiniAppUrl", () => {
  it("builds a Telegram Mini App deep link", () => {
    expect(buildTelegramMiniAppUrl("rustgpt_bot", "test", "demo-app")).toBe(
      "https://t.me/rustgpt_bot/test?startapp=demo-app",
    );
  });

  it("normalizes bot username and short name and encodes the slug", () => {
    expect(buildTelegramMiniAppUrl("@rustgpt_bot", "/test/", "demo app")).toBe(
      "https://t.me/rustgpt_bot/test?startapp=demo%20app",
    );
  });
});

describe("buildGatewayMiniAppUrl", () => {
  it("builds the /tma gateway URL from a public origin", () => {
    expect(buildGatewayMiniAppUrl("https://example.com/preview/demo-app", "demo-app")).toBe(
      "https://example.com/tma?tgWebAppStartParam=demo-app",
    );
  });
});
