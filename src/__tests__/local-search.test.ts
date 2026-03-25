import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  listKnowledgeMarkdownRelPaths,
  rankDocuments,
  searchLocalKnowledge,
  tokenizeQuery,
} from "../local-search.js";

describe("tokenizeQuery", () => {
  it("drops short tokens and stop words", () => {
    expect(tokenizeQuery("What is a Telegram Mini App?")).toEqual(["telegram", "mini", "app"]);
  });

  it("keeps Cyrillic words as tokens", () => {
    expect(tokenizeQuery("как сделать TMA")).toEqual(["как", "сделать", "tma"]);
  });
});

describe("rankDocuments", () => {
  const documents = [
    {
      file: "guides/testing-tma.md",
      content: "# Testing\nUse Playwright to test your Telegram Mini App in development.",
    },
    {
      file: "guides/ton-connect.md",
      content: "# Wallet\nThis file explains TON Connect integration.",
    },
  ];

  it("ranks matching documents first", () => {
    const results = rankDocuments("telegram mini app testing", documents);
    expect(results[0]?.file).toBe("guides/testing-tma.md");
    expect(results[0]?.section).toBe("Testing");
  });

  it("matches Cyrillic query tokens in corpus text", () => {
    const ruDocs = [
      {
        file: "guides/ru-tma.md",
        content: "# Руководство\nКак сделать TMA в Telegram Mini App.",
      },
    ];
    const results = rankDocuments("как сделать TMA", ruDocs);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]?.file).toBe("guides/ru-tma.md");
  });
});

describe("searchLocalKnowledge", () => {
  it("builds a fallback answer with sources", () => {
    const result = searchLocalKnowledge("telegram mini app", [
      {
        file: "guides/testing-tma.md",
        content: "# Testing\nUse Playwright to test your Telegram Mini App in development.",
      },
    ]);

    expect(result.answer).toContain("Local knowledge base fallback results");
    expect(result.sources).toEqual([
      {
        file: "guides/testing-tma.md",
        section: "Testing",
      },
    ]);
  });
});

describe("listKnowledgeMarkdownRelPaths", () => {
  it("lists markdown files but skips symlinked entries", () => {
    const root = mkdtempSync(join(tmpdir(), "kb-symlink-"));
    try {
      mkdirSync(join(root, "guides"));
      const realPath = join(root, "guides", "real.md");
      writeFileSync(realPath, "# Real\ncontent here");
      symlinkSync(realPath, join(root, "guides", "link.md"));

      const paths = listKnowledgeMarkdownRelPaths(root).sort();
      expect(paths).toEqual(["guides/real.md"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
