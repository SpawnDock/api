import { describe, expect, it } from "vitest";
import { buildQwenCodePrompt, extractQwenCodeResult } from "../code.js";

describe("buildQwenCodePrompt", () => {
  it("includes local knowledge excerpts and the query", () => {
    const prompt = buildQwenCodePrompt("telegram mini app", [
      {
        file: "guides/testing-tma.md",
        section: "Testing",
        snippet: "Use Playwright to test your Telegram Mini App.",
      },
    ]);

    expect(prompt).toContain("Relevant local knowledge excerpts:");
    expect(prompt).toContain("guides/testing-tma.md");
    expect(prompt).toContain("telegram mini app");
  });
});

describe("extractQwenCodeResult", () => {
  it("extracts JSON result from headless qwen output", () => {
    const output = JSON.stringify([
      { type: "system" },
      {
        type: "result",
        result: "{\"answer\":\"ok\",\"sources\":[{\"file\":\"guides/testing-tma.md\",\"section\":\"Testing\"}]}",
      },
    ]);

    expect(extractQwenCodeResult(output)).toEqual({
      answer: "ok",
      sources: [{ file: "guides/testing-tma.md", section: "Testing" }],
    });
  });

  it("supports fenced JSON in the result event", () => {
    const output = JSON.stringify([
      {
        type: "result",
        result: "```json\n{\"answer\":\"ok\",\"sources\":[]}\n```",
      },
    ]);

    expect(extractQwenCodeResult(output)).toEqual({
      answer: "ok",
      sources: [],
    });
  });
});
