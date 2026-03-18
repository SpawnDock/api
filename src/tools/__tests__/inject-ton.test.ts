// src/tools/__tests__/inject-ton.test.ts
import { describe, it, expect, vi, afterEach } from "vitest";
import { handleInjectTon } from "../inject-ton.js";
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "fs";
import { join } from "path";
import os from "os";
import { execSync } from "child_process";

// testDir must be module-level so the hoisted vi.mock factory can reference it
const testDir = join(os.tmpdir(), "inject-ton-test-" + Date.now());

vi.mock("../../license/checker.js", () => ({
  checkLicense: vi.fn().mockResolvedValue({
    tier: "pro",
    remaining_tma: 5,
    allows: (type: string, value: string) => {
      if (type === "ton_feature") return ["wallet", "payments"].includes(value);
      return true;
    },
  }),
}));

vi.mock("../../supabase/projects.js", () => ({
  getProject: vi.fn().mockImplementation(() => ({
    id: "proj-1", project_path: testDir, status: "scaffolded", template_type: "landing",
  })),
  updateProjectStatus: vi.fn(),
}));

describe("inject_ton", () => {

  afterEach(() => {
    if (existsSync(testDir)) rmSync(testDir, { recursive: true });
  });

  it("injects TON wallet files into project", async () => {
    // Setup minimal project
    mkdirSync(join(testDir, "src", "hooks"), { recursive: true });
    writeFileSync(join(testDir, "package.json"), '{"dependencies":{}}');
    execSync("git init && git add -A && git commit -m init", { cwd: testDir, stdio: "pipe" });

    const result = await handleInjectTon({
      user_id: 123,
      project_id: "proj-1",
      features: ["wallet"],
      network: "testnet",
    });

    expect(result.injected_files.length).toBeGreaterThan(0);
    expect(existsSync(join(testDir, "src", "hooks", "useTonConnect.ts"))).toBe(true);
  });
});
