// src/license/__tests__/checker.test.ts
import { describe, it, expect, vi } from "vitest";
import { checkLicense } from "../checker.js";

vi.mock("../../supabase/users.js", () => ({
  getUser: vi.fn().mockResolvedValue({
    id: 123,
    tier: "free",
    tma_created: 0,
    tma_limit: 1,
    expires_at: null,
  }),
}));

describe("checkLicense", () => {
  it("returns license for existing user", async () => {
    const license = await checkLicense(123);
    expect(license.tier).toBe("free");
    expect(license.remaining_tma).toBe(1);
  });

  it("allows checks against tier", async () => {
    const license = await checkLicense(123);
    expect(license.allows("template", "landing")).toBe(true);
    expect(license.allows("template", "shop")).toBe(false);
  });
});
