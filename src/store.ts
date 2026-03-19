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
    return JSON.parse(data) as StoreState;
  } catch {
    return emptyState();
  }
}

export function saveState(filePath: string, state: StoreState): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(state, null, 2));
}
