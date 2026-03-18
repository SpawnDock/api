import { describe, it, expect } from "vitest";
import { ToolError, UpgradeRequiredError, LimitReachedError } from "../errors.js";

describe("errors", () => {
  it("ToolError has name and tool fields", () => {
    const err = new ToolError("scaffold_tma", "template not found");
    expect(err.tool).toBe("scaffold_tma");
    expect(err.message).toBe("template not found");
    expect(err.toResponse()).toEqual({
      error: "TOOL_ERROR",
      tool: "scaffold_tma",
      message: "template not found",
    });
  });

  it("UpgradeRequiredError includes tier info", () => {
    const err = new UpgradeRequiredError("free", "pro");
    expect(err.toResponse()).toEqual({
      error: "UPGRADE_REQUIRED",
      tier: "free",
      required: "pro",
    });
  });

  it("LimitReachedError includes tier", () => {
    const err = new LimitReachedError("pro");
    expect(err.toResponse()).toEqual({
      error: "LIMIT_REACHED",
      tier: "pro",
    });
  });
});
