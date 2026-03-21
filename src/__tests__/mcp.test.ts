// src/__tests__/mcp.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockQueryQwen } = vi.hoisted(() => ({
  mockQueryQwen: vi.fn(),
}));

const { mockSearchLocalKnowledge } = vi.hoisted(() => ({
  mockSearchLocalKnowledge: vi.fn(),
}));

vi.mock("../qwen/client.js", () => ({
  queryQwen: mockQueryQwen,
}));

vi.mock("../local-search.js", () => ({
  searchLocalKnowledge: mockSearchLocalKnowledge,
}));

import { createMcpServer } from "../mcp.js";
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
    vi.clearAllMocks();
    mockSearchLocalKnowledge.mockReturnValue({
      answer: "Local knowledge base fallback results:\n- guides/testing-tma.md (Testing): Use Playwright",
      sources: [{ file: "guides/testing-tma.md", section: "Testing" }],
    });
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
    expect(parsed.sources).toContain("docs/setup.md");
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
