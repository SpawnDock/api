import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import {
  loadKnowledgeDocumentsFromDir,
  rankDocuments,
  searchLocalKnowledge,
  searchLocalKnowledgeContext,
} from "../local-search.js";

function sha256OfFile(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

describe("corpus immutability (US1 independent test)", () => {
  let corpusDir: string | undefined;

  afterEach(() => {
    if (corpusDir) {
      rmSync(corpusDir, { recursive: true, force: true });
      corpusDir = undefined;
    }
  });

  it("read/search paths leave corpus files bit-for-bit unchanged", () => {
    corpusDir = mkdtempSync(join(tmpdir(), "sd-corpus-"));
    const mdPath = join(corpusDir, "guide.md");
    writeFileSync(mdPath, "# Guide\n\nunique-token-alpha-beta for ranking.\n", "utf8");
    const before = sha256OfFile(mdPath);

    const docs = loadKnowledgeDocumentsFromDir(corpusDir);
    expect(docs).toHaveLength(1);

    rankDocuments("unique token alpha", docs);
    searchLocalKnowledgeContext("unique token alpha", docs);
    searchLocalKnowledge("unique token alpha", docs);

    const after = sha256OfFile(mdPath);
    expect(after).toBe(before);
  });
});
