// src/store.ts
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { StoreState } from "./types.js";

export const emptyState = (): StoreState => ({
  projects: [],
  pairingTokens: [],
  deviceCredentials: [],
  tunnelSessions: [],
});

export function loadState(filePath: string): StoreState {
  try {
    const data = readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(data) as Partial<StoreState> & Record<string, unknown>;
    return {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      pairingTokens: Array.isArray(parsed.pairingTokens) ? parsed.pairingTokens : [],
      deviceCredentials: Array.isArray(parsed.deviceCredentials) ? parsed.deviceCredentials : [],
      tunnelSessions: Array.isArray(parsed.tunnelSessions) ? parsed.tunnelSessions : [],
    };
  } catch {
    return emptyState();
  }
}

export function saveState(filePath: string, state: StoreState): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(state, null, 2));
}
