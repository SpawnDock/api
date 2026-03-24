import type { IncomingHttpHeaders } from "node:http";
import type { DeviceCredential, StoreState } from "./types.js";
import { config } from "./config.js";

const MCP_API_KEY_HEADER = "x-spawndock-mcp-api-key";
const BEARER_PREFIX = /^Bearer\s+/i;

function readHeaderValue(value: string | string[] | undefined): string | null {
  if (typeof value === "string") {
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const normalized = item.trim();
      if (normalized.length > 0) {
        return normalized;
      }
    }
  }

  return null;
}

export function readMcpApiKey(headers: IncomingHttpHeaders): string | null {
  const authorization = readHeaderValue(headers.authorization);
  if (authorization !== null && BEARER_PREFIX.test(authorization)) {
    return authorization.replace(BEARER_PREFIX, "").trim() || null;
  }

  return readHeaderValue(headers[MCP_API_KEY_HEADER]);
}

export function findDeviceCredentialByMcpApiKey(state: StoreState, mcpApiKey: string): DeviceCredential | null {
  return state.deviceCredentials.find((credential) =>
    credential.revokedAt === null && credential.mcpApiKey === mcpApiKey) ?? null;
}

export function authenticateMcpRequest(state: StoreState, headers: IncomingHttpHeaders): DeviceCredential | null {
  const mcpApiKey = readMcpApiKey(headers);
  if (mcpApiKey === null) {
    return null;
  }

  if (config.apiToken.length > 0 && mcpApiKey === config.apiToken) {
    return {
      id: "global_api_token",
      projectId: "global",
      label: "Global API token",
      secret: "",
      mcpApiKey: config.apiToken,
      createdAt: new Date(0).toISOString(),
      revokedAt: null,
    };
  }

  return findDeviceCredentialByMcpApiKey(state, mcpApiKey);
}
