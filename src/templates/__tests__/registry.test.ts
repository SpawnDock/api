import { describe, it, expect } from "vitest";
import { getTemplate, validateFeatures, listTemplates } from "../registry.js";

describe("registry", () => {
  it("returns template config by type", () => {
    const tpl = getTemplate("landing");
    expect(tpl).toBeDefined();
    expect(tpl!.type).toBe("landing");
    expect(tpl!.allowed_features).toContain("hero");
  });

  it("returns null for unknown template", () => {
    expect(getTemplate("unknown" as any)).toBeNull();
  });

  it("validates features against allowed list", () => {
    const result = validateFeatures("landing", ["hero", "cta"]);
    expect(result.valid).toBe(true);
  });

  it("rejects invalid features", () => {
    const result = validateFeatures("landing", ["cart"]);
    expect(result.valid).toBe(false);
    expect(result.invalid).toContain("cart");
  });

  it("lists all templates", () => {
    const list = listTemplates();
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list.some(t => t.type === "landing")).toBe(true);
  });

  it("lists all 6 templates", () => {
    const list = listTemplates();
    expect(list.length).toBe(6);
    const types = list.map(t => t.type).sort();
    expect(types).toEqual(["game", "landing", "menu", "portfolio", "quiz", "shop"]);
  });
});
