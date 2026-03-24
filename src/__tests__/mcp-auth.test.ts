import { describe, expect, it } from "vitest";
import { authenticateMcpRequest, findDeviceCredentialByMcpApiKey, readMcpApiKey } from "../mcp-auth.js";
import type { StoreState } from "../types.js";

delete process.env.API_TOKEN;

const state: StoreState = {
  projects: [],
  pairingTokens: [],
  deviceCredentials: [{
    id: "device_1",
    projectId: "project_1",
    label: "Test Device",
    secret: "secret_1",
    mcpApiKey: "mcp_valid_key",
    createdAt: "2026-03-22T00:00:00.000Z",
    revokedAt: null,
  }],
  tunnelSessions: [],
  userLocales: {},
};

describe("readMcpApiKey", () => {
  it("reads bearer tokens from Authorization", () => {
    expect(readMcpApiKey({ authorization: "Bearer mcp_valid_key" })).toBe("mcp_valid_key");
  });

  it("falls back to the explicit MCP API key header", () => {
    expect(readMcpApiKey({ "x-spawndock-mcp-api-key": "mcp_valid_key" })).toBe("mcp_valid_key");
  });

  it("returns null for missing credentials", () => {
    expect(readMcpApiKey({})).toBeNull();
  });
});

describe("findDeviceCredentialByMcpApiKey", () => {
  it("returns the active device credential for a known key", () => {
    expect(findDeviceCredentialByMcpApiKey(state, "mcp_valid_key")?.id).toBe("device_1");
  });

  it("returns null for unknown keys", () => {
    expect(findDeviceCredentialByMcpApiKey(state, "wrong_key")).toBeNull();
  });
});

describe("authenticateMcpRequest", () => {
  it("returns the authorized device credential", () => {
    expect(authenticateMcpRequest(state, {
      authorization: "Bearer mcp_valid_key",
    })?.id).toBe("device_1");
  });

  it("returns null when the key is missing or invalid", () => {
    expect(authenticateMcpRequest(state, {})).toBeNull();
    expect(authenticateMcpRequest(state, { authorization: "Bearer wrong_key" })).toBeNull();
  });
});
