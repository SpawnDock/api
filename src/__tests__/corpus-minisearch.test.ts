import { describe, expect, it } from "vitest";
import { rankCorpusWithMiniSearch, splitIntoSections, tokenizeRankTerms } from "../corpus-minisearch.js";

describe("corpus-minisearch", () => {
  it("splitIntoSections respects headings", () => {
    const parts = splitIntoSections("a.md", "# One\nx\n\n## Two\ny");
    expect(parts.map((p) => p.section)).toEqual(["One", "Two"]);
    expect(parts[0].content).toContain("x");
  });

  it("tokenizeRankTerms keeps Cyrillic tokens", () => {
    expect(tokenizeRankTerms("как сделать TMA")).toEqual(["как", "сделать", "tma"]);
  });

  it("rankCorpusWithMiniSearch surfaces the best matching section", () => {
    const ranked = rankCorpusWithMiniSearch("telegram WebApp mini app", [
      {
        file: "guides/x.md",
        content: "# Noise\nNothing here.\n\n# Telegram\nUse WebApp for Telegram Mini App.",
      },
    ]);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].section).toBe("Telegram");
    expect(ranked[0].file).toBe("guides/x.md");
  });
});
