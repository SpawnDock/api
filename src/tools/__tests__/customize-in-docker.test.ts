// src/tools/__tests__/customize-in-docker.test.ts
import { describe, it, expect, vi } from "vitest";
import { handleCustomizeInDocker } from "../customize-in-docker.js";

vi.mock("../../license/checker.js", () => ({
  checkLicense: vi.fn().mockResolvedValue({
    tier: "pro",
    remaining_tma: 5,
    allows: (_type: string, _value: string) => true,
  }),
}));

vi.mock("../../supabase/projects.js", () => ({
  getProject: vi.fn().mockResolvedValue({ id: "proj-1", project_path: "/tmp/test", status: "scaffolded", template_type: "landing" }),
  updateProjectStatus: vi.fn(),
}));

vi.mock("../../docker-git/client.js", () => ({
  runDockerGit: vi.fn().mockResolvedValue({
    status: "success",
    buildLog: "Build complete",
    buildPath: "/tmp/test/dist",
  }),
}));

vi.mock("../../templates/registry.js", () => ({
  getTemplate: vi.fn().mockReturnValue({ type: "landing" }),
}));

// Mock fs for prompt.md reading
vi.mock("fs", async () => {
  const actual = await vi.importActual("fs");
  return {
    ...actual,
    readFileSync: vi.fn().mockReturnValue("# Prompt content"),
    existsSync: vi.fn().mockReturnValue(true),
  };
});

describe("customize_in_docker", () => {
  it("runs docker-git and returns build path", async () => {
    const result = await handleCustomizeInDocker({
      user_id: 123,
      project_id: "proj-1",
      agent: "claude",
      prompt: "make it a sneakers shop",
      playwright: false,
    });

    expect(result.status).toBe("success");
    expect(result.build_path).toBe("/tmp/test/dist");
  });
});
