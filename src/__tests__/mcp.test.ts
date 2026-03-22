// src/__tests__/mcp.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockQueryQwen } = vi.hoisted(() => ({
  mockQueryQwen: vi.fn(),
}));

const { mockSearchLocalKnowledge } = vi.hoisted(() => ({
  mockSearchLocalKnowledge: vi.fn(),
}));

const { mockRunQwenSearchInContainer } = vi.hoisted(() => ({
  mockRunQwenSearchInContainer: vi.fn(),
}));

vi.mock("../qwen/client.js", () => ({
  queryQwen: mockQueryQwen,
}));

vi.mock("../local-search.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../local-search.js")>();
  return {
    ...actual,
    searchLocalKnowledge: mockSearchLocalKnowledge,
  };
});

vi.mock("../qwen/container-runner.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../qwen/container-runner.js")>();
  return {
    ...actual,
    runQwenSearchInContainer: mockRunQwenSearchInContainer,
  };
});

import { createMcpServer } from "../mcp.js";
import { QwenContainerError } from "../qwen/container-runner.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

type ContentItem = { type: string; text: string };

async function createConnectedClient() {
  const server = createMcpServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test-client", version: "0.0.1" });
  await client.connect(clientTransport);
  return client;
}

describe("MCP search tool", () => {
  beforeEach(() => {
    vi.stubEnv("QWEN_MODE", "http");
    vi.clearAllMocks();
    mockSearchLocalKnowledge.mockReturnValue({
      answer: "Local knowledge base fallback results:\n- guides/testing-tma.md (Testing): Use Playwright",
      sources: [{ file: "guides/testing-tma.md", section: "Testing" }],
    });
    mockRunQwenSearchInContainer.mockReset();
  });

  it("server is defined with correct name", () => {
    const server = createMcpServer();
    expect(server).toBeDefined();
  });

  it("returns results on valid query", async () => {
    mockQueryQwen.mockResolvedValueOnce({
      answer: "Use TMA SDK v2",
      sources: ["docs/setup.md"],
    });

    const client = await createConnectedClient();
    const result = await client.callTool({ name: "search", arguments: { query: "how to set up TMA" } });

    expect(result.isError).toBeFalsy();
    const content = result.content as ContentItem[];
    expect(content).toHaveLength(1);
    const parsed = JSON.parse(content[0].text);
    expect(parsed.answer).toBe("Use TMA SDK v2");
    expect(parsed.sources.map((s: { file: string }) => s.file)).toContain("docs/setup.md");
  });

  it("empty query returns spec-compliant error", async () => {
    const client = await createConnectedClient();
    const result = await client.callTool({ name: "search", arguments: { query: "" } });

    expect(result.isError).toBe(true);
    const content = result.content as ContentItem[];
    const parsed = JSON.parse(content[0].text);
    expect(parsed.error).toMatch(/Query is required/);
  });

  it("whitespace-only query returns spec-compliant error", async () => {
    const client = await createConnectedClient();
    const result = await client.callTool({ name: "search", arguments: { query: "   " } });

    expect(result.isError).toBe(true);
    const content = result.content as ContentItem[];
    const parsed = JSON.parse(content[0].text);
    expect(parsed.error).toMatch(/Query is required/);
  });

  it("query over 2000 chars returns spec-compliant error", async () => {
    const client = await createConnectedClient();
    const longQuery = "a".repeat(2001);
    const result = await client.callTool({ name: "search", arguments: { query: longQuery } });

    expect(result.isError).toBe(true);
    const content = result.content as ContentItem[];
    const parsed = JSON.parse(content[0].text);
    expect(parsed.error).toMatch(/2000 characters/);
  });

  it("Qwen API error returns 'Knowledge service unavailable'", async () => {
    mockQueryQwen.mockRejectedValueOnce(new Error("Qwen API error (503): Service Unavailable"));

    const client = await createConnectedClient();
    const result = await client.callTool({ name: "search", arguments: { query: "some query" } });

    expect(result.isError).toBe(true);
    const content = result.content as ContentItem[];
    const parsed = JSON.parse(content[0].text);
    expect(parsed.error).toBe("Knowledge service unavailable");
  });

  it("timeout returns 'Search timeout'", async () => {
    mockQueryQwen.mockRejectedValueOnce(new Error("Search timeout"));

    const client = await createConnectedClient();
    const result = await client.callTool({ name: "search", arguments: { query: "some query" } });

    expect(result.isError).toBe(true);
    const content = result.content as ContentItem[];
    const parsed = JSON.parse(content[0].text);
    expect(parsed.error).toBe("Search timeout");
  });

  it("falls back to local knowledge search when upstream fetch fails", async () => {
    mockQueryQwen.mockRejectedValueOnce(new Error("fetch failed"));

    const client = await createConnectedClient();
    const result = await client.callTool({ name: "search", arguments: { query: "telegram mini app testing" } });

    expect(result.isError).toBeFalsy();
    const content = result.content as ContentItem[];
    const parsed = JSON.parse(content[0].text);
    expect(parsed.answer).toContain("Local knowledge base fallback results");
    expect(parsed.sources[0].file).toBe("guides/testing-tma.md");
  });
});

describe("MCP search tool (QWEN_MODE=container)", () => {
  beforeEach(() => {
    vi.stubEnv("QWEN_MODE", "container");
    vi.stubEnv("QWEN_KNOWLEDGE_HOST_PATH", "/tmp/spawndock-test-knowledge");
    vi.clearAllMocks();
    mockRunQwenSearchInContainer.mockResolvedValue(
      JSON.stringify([
        {
          type: "result",
          result: JSON.stringify({
            answer: "from container",
            sources: [{ file: "guides/testing-tma.md", section: "Testing" }],
          }),
        },
      ]),
    );
  });

  it("returns parsed container stdout as search result", async () => {
    const client = await createConnectedClient();
    const result = await client.callTool({ name: "search", arguments: { query: "telegram mini app" } });

    expect(result.isError).toBeFalsy();
    const content = result.content as ContentItem[];
    const parsed = JSON.parse(content[0].text);
    expect(parsed.answer).toBe("from container");
    expect(parsed.sources[0].file).toBe("guides/testing-tma.md");
    expect(mockRunQwenSearchInContainer).toHaveBeenCalled();
  });

  it("returns correlation id when container runner fails", async () => {
    mockRunQwenSearchInContainer.mockRejectedValueOnce(
      new QwenContainerError("Search timeout", "corr-mcp-1"),
    );

    const client = await createConnectedClient();
    const result = await client.callTool({ name: "search", arguments: { query: "telegram mini app" } });

    expect(result.isError).toBe(true);
    const content = result.content as ContentItem[];
    const parsed = JSON.parse(content[0].text);
    expect(parsed.error).toBe("Search timeout");
    expect(parsed.correlationId).toBe("corr-mcp-1");
  });

  it("second search still works after a container error", async () => {
    mockRunQwenSearchInContainer
      .mockRejectedValueOnce(new QwenContainerError("fail once", "c1"))
      .mockResolvedValueOnce(
        JSON.stringify([
          {
            type: "result",
            result: JSON.stringify({ answer: "ok", sources: [] }),
          },
        ]),
      );

    const client = await createConnectedClient();
    const first = await client.callTool({ name: "search", arguments: { query: "a" } });
    expect(first.isError).toBe(true);

    const second = await client.callTool({ name: "search", arguments: { query: "b" } });
    expect(second.isError).toBeFalsy();
    const parsed = JSON.parse((second.content as ContentItem[])[0].text);
    expect(parsed.answer).toBe("ok");
  });
});
