import { describe, expect, it } from "vitest";
import { rankDocuments, searchLocalKnowledge, tokenizeQuery } from "../local-search.js";

describe("tokenizeQuery", () => {
  it("drops short tokens and stop words", () => {
    expect(tokenizeQuery("What is a Telegram Mini App?")).toEqual(["telegram", "mini", "app"]);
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
