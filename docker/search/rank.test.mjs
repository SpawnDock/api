import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, it, beforeEach, afterEach } from "node:test";
import { rankKnowledgeForQuery, splitIntoSections } from "./knowledge-rank.mjs";

describe("splitIntoSections", () => {
  it("chunks by headings", () => {
    const parts = splitIntoSections("g/x.md", "# A\nline\n\n## B\nother");
    assert.equal(parts.length, 2);
    assert.equal(parts[0].section, "A");
    assert.ok(parts[0].content.includes("line"));
    assert.equal(parts[1].section, "B");
  });
});

describe("rankKnowledgeForQuery (MiniSearch)", () => {
  let root;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "search-rank-"));
    mkdirSync(join(root, "guides"));
    writeFileSync(
      join(root, "guides", "tma.md"),
      ["# Telegram Mini App", "Use WebApp SDK for TMA buttons.", "", "# Deploy", "Use spawn dock deploy."].join("\n"),
    );
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("returns Telegram section for english query", () => {
    const r = rankKnowledgeForQuery("telegram WebApp SDK buttons", root);
    assert.ok(r.length >= 1);
    assert.ok(r.some((x) => x.file === "guides/tma.md" && x.section === "Telegram Mini App"));
  });

  it("falls back to legacy when minisearch has no overlap", () => {
    const r = rankKnowledgeForQuery("zzzznomatch____", root);
    assert.equal(r.length, 0);
  });

  it("matches Cyrillic query against Cyrillic heading", () => {
    writeFileSync(
      join(root, "guides", "ru.md"),
      "# Как сделать TMA\nИспользуйте Telegram Mini App SDK.\n",
    );
    const r = rankKnowledgeForQuery("как сделать TMA", root);
    assert.ok(r.some((x) => x.file === "guides/ru.md" && x.section.includes("TMA")));
  });
});
