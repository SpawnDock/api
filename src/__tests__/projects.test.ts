// src/__tests__/projects.test.ts
import { describe, it, expect } from "vitest";
import {
  normalizeSlug,
  createProject,
  claimPairingToken,
  parsePreviewRoute,
  buildLaunchUrl,
  resolveMiniAppProjectSlug,
  resolveOwnedProjectLaunchInfo,
  uniqueSlug,
} from "../projects.js";
import { emptyState } from "../store.js";

describe("normalizeSlug", () => {
  it("lowercases and replaces non-alphanumeric", () => {
    expect(normalizeSlug("My App 2")).toBe("my-app-2");
  });
  it("trims leading/trailing dashes", () => {
    expect(normalizeSlug("--hello--")).toBe("hello");
  });
  it("returns 'project' for empty input", () => {
    expect(normalizeSlug("   ")).toBe("project");
  });
});

describe("buildLaunchUrl", () => {
  it("builds correct URL", () => {
    expect(buildLaunchUrl("http://localhost:3000", "my-app")).toBe("http://localhost:3000/preview/my-app");
  });
  it("strips trailing slash from origin", () => {
    expect(buildLaunchUrl("http://localhost:3000/", "my-app")).toBe("http://localhost:3000/preview/my-app");
  });
});

describe("uniqueSlug", () => {
  it("returns base slug when no conflict", () => {
    expect(uniqueSlug(emptyState(), "my-app")).toBe("my-app");
  });
  it("appends number when slug exists", () => {
    const { state } = createProject(emptyState(), { title: "test", slug: "my-app" });
    expect(uniqueSlug(state, "my-app")).toBe("my-app-2");
  });
});

describe("createProject", () => {
  it("creates project with pairing token", () => {
    const result = createProject(emptyState(), { title: "Test App" });
    expect(result.project.title).toBe("Test App");
    expect(result.project.status).toBe("draft");
    expect(result.pairingToken.claimedAt).toBeNull();
    expect(result.state.projects).toHaveLength(1);
    expect(result.state.pairingTokens).toHaveLength(1);
    expect(new Date(result.pairingToken.expiresAt).getTime() - new Date(result.pairingToken.createdAt).getTime())
      .toBe(30 * 60 * 1000);
  });

  it("normalizes slug from title", () => {
    const result = createProject(emptyState(), { title: "My Cool App!" });
    expect(result.project.slug).toBe("my-cool-app");
  });
});

describe("claimPairingToken", () => {
  it("claims valid token and creates device credential with mcpApiKey", () => {
    const { state, pairingToken } = createProject(emptyState(), { title: "Test" });
    const result = claimPairingToken(state, pairingToken.token);
    expect("error" in result).toBe(false);
    if (!("error" in result)) {
      expect(result.deviceCredential.mcpApiKey).toBeTruthy();
      expect(result.state.deviceCredentials).toHaveLength(1);
      expect(result.state.projects[0].status).toBe("active");
    }
  });

  it("rejects unknown token", () => {
    const result = claimPairingToken(emptyState(), "nonexistent");
    expect("error" in result && result.error).toBe("TokenNotFound");
  });

  it("replays the existing device credential for an already claimed token", () => {
    const { state, pairingToken } = createProject(emptyState(), { title: "Test" });
    const first = claimPairingToken(state, pairingToken.token);
    if ("error" in first) throw new Error("should not fail");
    const second = claimPairingToken(first.state, pairingToken.token);
    expect("error" in second).toBe(false);
    if (!("error" in second)) {
      expect(second.deviceCredential.id).toBe(first.deviceCredential.id);
      expect(second.deviceCredential.secret).toBe(first.deviceCredential.secret);
      expect(second.mcpApiKey).toBe(first.mcpApiKey);
    }
  });
});

describe("parsePreviewRoute", () => {
  it("parses /preview/slug/path", () => {
    expect(parsePreviewRoute("/preview/my-app/index.html")).toEqual({ slug: "my-app", path: "/index.html" });
  });
  it("parses /preview/slug without path", () => {
    expect(parsePreviewRoute("/preview/my-app")).toEqual({ slug: "my-app", path: "/" });
  });
  it("returns null for non-preview paths", () => {
    expect(parsePreviewRoute("/api/projects")).toBeNull();
  });
});

describe("resolveMiniAppProjectSlug", () => {
  it("uses tgWebAppStartParam first", () => {
    expect(resolveMiniAppProjectSlug(["demo-app", "fallback-app", "legacy-app"])).toBe("demo-app");
  });

  it("skips empty values", () => {
    expect(resolveMiniAppProjectSlug([null, "   ", "fallback-app"])).toBe("fallback-app");
  });

  it("returns null when no slug is present", () => {
    expect(resolveMiniAppProjectSlug([null, undefined, ""])).toBeNull();
  });
});

describe("resolveOwnedProjectLaunchInfo", () => {
  it("returns project info only to the owner", () => {
    const { state } = createProject(emptyState(), { title: "Owned App", ownerTelegramId: 42 });
    const owned = resolveOwnedProjectLaunchInfo(state, "owned-app", 42, "http://localhost:3000");
    const чужой = resolveOwnedProjectLaunchInfo(state, "owned-app", 43, "http://localhost:3000");

    expect(owned.project?.slug).toBe("owned-app");
    expect(чужой.project).toBeNull();
  });
});
