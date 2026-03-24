// src/routes/bot-auth.ts
import { config } from "../config.js";

export function isAuthorizedBotRequest(headers: Record<string, string | string[] | undefined>): boolean {
  const secret = readSecretHeader(headers.authorization) ?? readSecretHeader(headers["x-spawndock-bot-secret"]);
  return secret === config.botSecret;
}

function readSecretHeader(value: string | string[] | undefined): string | null {
  if (typeof value === "string" && value.length > 0) {
    const bearer = /^Bearer\s+(.+)$/i.exec(value);
    return bearer?.[1]?.trim() || value.trim();
  }

  if (Array.isArray(value) && value.length > 0) {
    return readSecretHeader(value[0]);
  }

  return null;
}
