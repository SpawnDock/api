export class ToolError extends Error {
  constructor(public tool: string, message: string) {
    super(message);
    this.name = "ToolError";
  }

  toResponse() {
    return { error: "TOOL_ERROR", tool: this.tool, message: this.message };
  }
}

export class UpgradeRequiredError extends Error {
  constructor(public tier: string, public required: string) {
    super(`Upgrade required: ${tier} → ${required}`);
    this.name = "UpgradeRequiredError";
  }

  toResponse() {
    return { error: "UPGRADE_REQUIRED", tier: this.tier, required: this.required };
  }
}

export class LimitReachedError extends Error {
  constructor(public tier: string) {
    super(`TMA limit reached for tier: ${tier}`);
    this.name = "LimitReachedError";
  }

  toResponse() {
    return { error: "LIMIT_REACHED", tier: this.tier };
  }
}
