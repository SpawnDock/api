import { describe, it, expect, afterEach } from "vitest";
import { scaffoldProject } from "../engine.js";
import { existsSync, readFileSync, rmSync } from "fs";
import { join } from "path";
import os from "os";

describe("engine", () => {
  const testDir = join(os.tmpdir(), "mcp-tma-test-" + Date.now());

  afterEach(() => {
    if (existsSync(testDir)) rmSync(testDir, { recursive: true });
  });

  it("copies template and substitutes variables", async () => {
    const result = await scaffoldProject({
      type: "landing",
      name: "My Landing",
      theme: "dark",
      colors: { primary: "#fff", secondary: "#ccc", background: "#000" },
      locale: "en",
      features: ["hero", "cta"],
      outputDir: testDir,
    });

    expect(result.filesCreated).toBeGreaterThan(0);
    expect(existsSync(join(testDir, "package.json"))).toBe(true);

    const pkg = readFileSync(join(testDir, "package.json"), "utf-8");
    expect(pkg).toContain("my-landing"); // {{PROJECT_SLUG}} substituted

    const app = readFileSync(join(testDir, "src", "App.tsx"), "utf-8");
    expect(app).toContain("#000"); // background color substituted
    expect(app).not.toContain("{{");
  });

  it("initializes git repo", async () => {
    await scaffoldProject({
      type: "landing",
      name: "Git Test",
      theme: "light",
      colors: { primary: "#000", secondary: "#333", background: "#fff" },
      locale: "en",
      features: ["hero"],
      outputDir: testDir,
    });

    expect(existsSync(join(testDir, ".git"))).toBe(true);
  });
});
