// src/docker-git/__tests__/client.test.ts
import { describe, it, expect, vi } from "vitest";
import { buildCommand, type DockerGitOptions } from "../client.js";

describe("docker-git client", () => {
  it("builds basic command", () => {
    const cmd = buildCommand({
      projectPath: "/tmp/project",
      agent: "claude",
      prompt: "customize this shop",
    });
    expect(cmd).toContain("docker-git");
    expect(cmd).toContain("--auto=claude");
  });

  it("includes --mcp-playwright when enabled", () => {
    const cmd = buildCommand({
      projectPath: "/tmp/project",
      agent: "auto",
      prompt: "test this",
      playwright: true,
    });
    expect(cmd).toContain("--mcp-playwright");
    expect(cmd).toContain("--auto");
    expect(cmd).not.toContain("--auto=");
  });

  it("includes --force flag", () => {
    const cmd = buildCommand({
      projectPath: "/tmp/project",
      agent: "codex",
      prompt: "build",
      force: true,
    });
    expect(cmd).toContain("--force");
  });
});
