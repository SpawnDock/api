import { describe, it, expect, vi, beforeEach } from "vitest";
import { queryQwen } from "../client.js";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

describe("queryQwen", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("sends query and returns parsed result", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({
        choices: [{ message: { content: JSON.stringify({
          answer: "Call WebApp.ready()",
          sources: [{ file: "guides/webapp-api.md", section: "Initialization" }],
        }) } }],
      }),
    });
    const result = await queryQwen("how to init TMA", { apiUrl: "http://localhost:8080", timeoutMs: 5000 });
    expect(result.answer).toBe("Call WebApp.ready()");
    expect(result.sources).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledWith("http://localhost:8080/v1/chat/completions", expect.objectContaining({ method: "POST" }));
  });

  it("throws on non-ok response", async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 500, text: () => Promise.resolve("Internal error") });
    await expect(queryQwen("test", { apiUrl: "http://localhost:8080", timeoutMs: 5000 })).rejects.toThrow("Qwen API error");
  });

  it("handles timeout via AbortSignal", async () => {
    mockFetch.mockRejectedValue(new DOMException("aborted", "AbortError"));
    await expect(queryQwen("test", { apiUrl: "http://localhost:8080", timeoutMs: 100 })).rejects.toThrow("Search timeout");
  });
});
