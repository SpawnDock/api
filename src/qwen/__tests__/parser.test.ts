import { describe, it, expect } from "vitest";
import { parseQwenResponse } from "../parser.js";

describe("parseQwenResponse", () => {
  it("parses valid JSON response", () => {
    const raw = JSON.stringify({
      answer: "Use MainButton for checkout",
      sources: [{ file: "guides/webapp-api.md", section: "MainButton" }],
    });
    const result = parseQwenResponse(raw);
    expect(result.answer).toBe("Use MainButton for checkout");
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].file).toBe("guides/webapp-api.md");
  });

  it("falls back for plain text response", () => {
    const raw = "Just use WebApp.ready() on mount";
    const result = parseQwenResponse(raw);
    expect(result.answer).toBe("Just use WebApp.ready() on mount");
    expect(result.sources).toEqual([]);
  });

  it("falls back for malformed JSON", () => {
    const raw = '{"answer": "test", broken';
    const result = parseQwenResponse(raw);
    expect(result.answer).toContain("test");
    expect(result.sources).toEqual([]);
  });

  it("handles response with answer but no sources field", () => {
    const raw = JSON.stringify({ answer: "Some answer" });
    const result = parseQwenResponse(raw);
    expect(result.answer).toBe("Some answer");
    expect(result.sources).toEqual([]);
  });
});
