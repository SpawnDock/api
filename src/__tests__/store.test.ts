// src/__tests__/store.test.ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, unlinkSync, mkdirSync, rmdirSync } from "node:fs";
import { loadState, saveState, emptyState } from "../store.js";

const TEST_DIR = ".test-state";
const TEST_FILE = `${TEST_DIR}/state.json`;

describe("store", () => {
  beforeEach(() => {
    mkdirSync(TEST_DIR, { recursive: true });
  });

  afterEach(() => {
    try { unlinkSync(TEST_FILE); } catch {}
    try { rmdirSync(TEST_DIR); } catch {}
  });

  it("returns empty state when file does not exist", () => {
    const state = loadState(`${TEST_DIR}/nonexistent.json`);
    expect(state).toEqual(emptyState());
  });

  it("saves and loads state", () => {
    const state = {
      ...emptyState(),
      projects: [{
        id: "1",
        slug: "test",
        title: "Test",
        templateId: "nextjs",
        ownerTelegramId: null,
        createdAt: "2026-01-01",
        status: "draft" as const,
      }],
    };
    saveState(TEST_FILE, state);
    expect(existsSync(TEST_FILE)).toBe(true);
    const loaded = loadState(TEST_FILE);
    expect(loaded.projects).toHaveLength(1);
    expect(loaded.projects[0].slug).toBe("test");
  });
});
