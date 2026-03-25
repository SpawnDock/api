import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("queryKnowledgeSearchHttp", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("POSTs to /knowledge/api/v1/search and maps response", async () => {
    vi.stubEnv("SEARCH_REST_API", "true");
    vi.stubEnv("SEARCH_API_URL", "http://search:8790");
    vi.stubEnv("QWEN_TIMEOUT_MS", "5000");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        answer: '{"answer":"Hi","sources":[]}',
        sources: [{ path: "guides/a.md", title: "A" }],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { queryKnowledgeSearchHttp } = await import("../qwen/search-http.js");
    const result = await queryKnowledgeSearchHttp("system prompt");

    expect(fetchMock).toHaveBeenCalledWith(
      "http://search:8790/knowledge/api/v1/search",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "content-type": "application/json" }),
      }),
    );
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init?.body as string)).toEqual({ query: "system prompt" });
    expect(result.answer).toContain("Hi");
    expect(result.sources[0]?.file).toBe("guides/a.md");
  });

  it("sends Bearer when API_TOKEN set", async () => {
    vi.stubEnv("SEARCH_API_URL", "http://127.0.0.1:9");
    vi.stubEnv("API_TOKEN", "secret");
    vi.stubEnv("QWEN_TIMEOUT_MS", "5000");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ answer: "x", sources: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { queryKnowledgeSearchHttp } = await import("../qwen/search-http.js");
    await queryKnowledgeSearchHttp("q");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer secret");
  });
});
