// src/supabase/__tests__/projects.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createProject, updateProjectStatus, getProject, type ProjectRecord } from "../projects.js";

const mockFrom = vi.fn();
vi.mock("../client.js", () => ({
  getSupabaseClient: () => ({ from: mockFrom }),
}));

describe("projects", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("createProject inserts a new project with template_type", async () => {
    const insertMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: { id: "uuid-1", user_id: 123, status: "scaffolded", template_type: "landing" },
          error: null,
        }),
      }),
    });
    mockFrom.mockReturnValue({ insert: insertMock });

    const project = await createProject(123, "/path/to/project", "landing");
    expect(mockFrom).toHaveBeenCalledWith("projects");
    expect(project.status).toBe("scaffolded");
    expect(project.template_type).toBe("landing");
  });

  it("updateProjectStatus updates status", async () => {
    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });
    mockFrom.mockReturnValue({ update: updateMock });

    await updateProjectStatus("uuid-1", "deployed", "https://app.pages.dev");
    expect(updateMock).toHaveBeenCalled();
  });
});
