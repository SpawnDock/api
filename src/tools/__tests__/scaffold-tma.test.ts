// src/tools/__tests__/scaffold-tma.test.ts
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { handleScaffoldTma } from "../scaffold-tma.js";
import { rmSync, existsSync } from "fs";
import { join } from "path";
import os from "os";

vi.mock("../../license/checker.js", () => ({
  checkLicense: vi.fn().mockResolvedValue({
    tier: "pro",
    remaining_tma: 5,
    allows: (type: string, value: string) => {
      if (type === "template") return ["landing", "portfolio", "shop", "menu", "quiz"].includes(value);
      return true;
    },
  }),
}));

vi.mock("../../supabase/projects.js", () => ({
  createProject: vi.fn().mockResolvedValue({ id: "test-uuid", status: "scaffolded" }),
}));

vi.mock("../../supabase/users.js", () => ({
  incrementTmaCount: vi.fn(),
}));

describe("scaffold_tma", () => {
  const workspaceDir = join(os.tmpdir(), "scaffold-test-" + Date.now());

  beforeEach(() => {
    process.env.WORKSPACE_DIR = workspaceDir;
  });

  afterEach(() => {
    if (existsSync(workspaceDir)) rmSync(workspaceDir, { recursive: true });
    delete process.env.WORKSPACE_DIR;
  });

  it("scaffolds a landing project", async () => {
    const result = await handleScaffoldTma({
      user_id: 123,
      type: "landing",
      name: "Test Landing",
      theme: "dark",
      colors: { primary: "#fff", secondary: "#ccc", background: "#000" },
      locale: "en",
      features: ["hero", "cta"],
    });

    expect(result.project_id).toBe("test-uuid");
    expect(result.template_used).toBe("landing");
    expect(result.files_created).toBeGreaterThan(0);
  });

  it("rejects invalid features", async () => {
    await expect(handleScaffoldTma({
      user_id: 123,
      type: "landing",
      name: "Bad",
      theme: "light",
      colors: { primary: "#000", secondary: "#333", background: "#fff" },
      locale: "en",
      features: ["cart"],
    })).rejects.toThrow("Invalid features");
  });
});
