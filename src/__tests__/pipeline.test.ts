// src/__tests__/pipeline.test.ts
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { handleScaffoldTma } from "../tools/scaffold-tma.js";
import { handleInjectTon } from "../tools/inject-ton.js";
import os from "os";
import { join } from "path";
import { rmSync, existsSync } from "fs";

// Mock external dependencies
vi.mock("../license/checker.js", () => ({
  checkLicense: vi.fn().mockResolvedValue({
    tier: "business",
    remaining_tma: 99,
    allows: () => true,
  }),
}));

vi.mock("../supabase/projects.js", () => {
  let storedPath = "";
  return {
    createProject: vi.fn().mockImplementation((_uid: number, path: string) => {
      storedPath = path;
      return { id: "int-test-1", status: "scaffolded", template_type: "landing" };
    }),
    getProject: vi.fn().mockImplementation(() => ({
      id: "int-test-1", project_path: storedPath, status: "scaffolded", template_type: "landing",
    })),
    updateProjectStatus: vi.fn(),
  };
});

vi.mock("../supabase/users.js", () => ({
  incrementTmaCount: vi.fn(),
}));

describe("pipeline integration (mocked externals)", () => {
  const testDir = join(os.tmpdir(), "pipeline-test-" + Date.now());

  beforeEach(() => {
    process.env.WORKSPACE_DIR = testDir;
  });

  afterEach(() => {
    if (existsSync(testDir)) rmSync(testDir, { recursive: true });
    delete process.env.WORKSPACE_DIR;
  });

  it("scaffold → inject_ton produces a valid project", async () => {
    // Step 1: Scaffold
    const scaffold = await handleScaffoldTma({
      user_id: 1,
      type: "landing",
      name: "Pipeline Test",
      theme: "dark",
      colors: { primary: "#fff", secondary: "#ccc", background: "#111" },
      locale: "en",
      features: ["hero", "cta"],
    });

    expect(scaffold.files_created).toBeGreaterThan(0);

    // Step 2: Inject TON
    const ton = await handleInjectTon({
      user_id: 1,
      project_id: "int-test-1",
      features: ["wallet"],
      network: "testnet",
    });

    expect(ton.injected_files).toContain("src/hooks/useTonConnect.ts");
  });
});
