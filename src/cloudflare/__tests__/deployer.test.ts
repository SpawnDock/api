// src/cloudflare/__tests__/deployer.test.ts
import { describe, it, expect, vi } from "vitest";
import { buildDeployCommand } from "../deployer.js";

describe("deployer", () => {
  it("builds wrangler deploy command", () => {
    const cmd = buildDeployCommand({
      projectName: "my-tma",
      buildDir: "/tmp/project/dist",
    });
    expect(cmd).toContain("wrangler pages deploy");
    expect(cmd).toContain("--project-name=my-tma");
    expect(cmd).toContain("/tmp/project/dist");
  });
});
