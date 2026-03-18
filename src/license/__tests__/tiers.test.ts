// src/license/__tests__/tiers.test.ts
import { describe, it, expect } from "vitest";
import { TIERS, getTier, canUseTemplate, canUseTonFeature, canUseAgent } from "../tiers.js";

describe("tiers", () => {
  it("free tier allows landing and portfolio only", () => {
    expect(canUseTemplate("free", "landing")).toBe(true);
    expect(canUseTemplate("free", "portfolio")).toBe(true);
    expect(canUseTemplate("free", "shop")).toBe(false);
    expect(canUseTemplate("free", "game")).toBe(false);
  });

  it("pro tier allows shop, menu, quiz additionally", () => {
    expect(canUseTemplate("pro", "shop")).toBe(true);
    expect(canUseTemplate("pro", "menu")).toBe(true);
    expect(canUseTemplate("pro", "quiz")).toBe(true);
    expect(canUseTemplate("pro", "game")).toBe(false);
  });

  it("business tier allows all templates", () => {
    expect(canUseTemplate("business", "game")).toBe(true);
  });

  it("free tier has no TON features", () => {
    expect(canUseTonFeature("free", "wallet")).toBe(false);
  });

  it("pro tier has wallet and payments", () => {
    expect(canUseTonFeature("pro", "wallet")).toBe(true);
    expect(canUseTonFeature("pro", "payments")).toBe(true);
    expect(canUseTonFeature("pro", "nft")).toBe(false);
  });

  it("business tier has all TON features", () => {
    expect(canUseTonFeature("business", "nft")).toBe(true);
    expect(canUseTonFeature("business", "jettons")).toBe(true);
  });

  it("free tier only allows codex", () => {
    expect(canUseAgent("free", "codex")).toBe(true);
    expect(canUseAgent("free", "claude")).toBe(false);
  });

  it("getTier returns correct limits", () => {
    expect(getTier("free").tmaLimit).toBe(1);
    expect(getTier("pro").tmaLimit).toBe(10);
    expect(getTier("business").tmaLimit).toBe(Infinity);
  });
});
