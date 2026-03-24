// src/store.ts
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { StoreState } from "./types.js";

export const emptyState = (): StoreState => ({
  projects: [],
  pairingTokens: [],
  deviceCredentials: [],
  tunnelSessions: [],
  userLocales: {},
});

export function loadState(filePath: string): StoreState {
  try {
    const data = readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(data) as StoreState;
    if (!parsed.userLocales || typeof parsed.userLocales !== "object") {
      parsed.userLocales = {};
    }
    return parsed;
  } catch {
    return emptyState();
  }
}

export function saveState(filePath: string, state: StoreState): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(state, null, 2));
}
