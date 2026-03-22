import { describe, it, expect } from "vitest";
import { sanitizeSearchResultSources } from "../qwen/source-guard.js";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";

describe("sanitizeSearchResultSources", () => {
  it("drops path traversal and empty file entries", () => {
    const root = mkdtempSync(join(tmpdir(), "kg-"));
    try {
      const result = sanitizeSearchResultSources(
        {
          answer: "a",
          sources: [
            { file: "guides/ok.md", section: "S" },
            { file: "../escape.md", section: "X" },
            { file: "", section: "Y" },
          ],
        },
        root,
      );
      expect(result.sources).toEqual([{ file: "guides/ok.md", section: "S" }]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
