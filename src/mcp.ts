// src/mcp.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { queryQwen } from "./qwen/client.js";
import { config } from "./config.js";
import { searchLocalKnowledge } from "./local-search.js";

const MAX_QUERY_LENGTH = 2000;

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "mcp-tma-knowledge",
    version: "0.1.0",
  });

  server.tool(
    "search",
    "Search the TMA knowledge base for development guidance, templates, and best practices",
    {
      query: z.string(),
    },
    async ({ query }) => {
      // Manual validation for spec-compliant error messages
      if (!query || query.trim().length === 0 || query.length > MAX_QUERY_LENGTH) {
        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({ error: "Query is required and must be under 2000 characters" }),
          }],
          isError: true,
        };
      }

      try {
        const llmOptions = config.openrouterApiKey
          ? {
              apiUrl: "https://openrouter.ai/api",
              apiKey: config.openrouterApiKey,
              model: config.openrouterModel,
              timeoutMs: config.qwenTimeoutMs,
            }
          : {
              apiUrl: config.qwenApiUrl,
              timeoutMs: config.qwenTimeoutMs,
            };

        const result = await queryQwen(query, llmOptions);

        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          }],
        };
      } catch (err: any) {
        if (shouldUseLocalFallback(err)) {
          const fallback = searchLocalKnowledge(query);

          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify(fallback, null, 2),
            }],
          };
        }

        const message = err.message.includes("timeout")
          ? "Search timeout"
          : err.message.includes("Qwen API")
            ? "Knowledge service unavailable"
            : err.message;

        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({ error: message }),
          }],
          isError: true,
        };
      }
    },
  );

  return server;
}

function shouldUseLocalFallback(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);

  return (
    message.includes("fetch failed") ||
    message.includes("ECONNREFUSED") ||
    message.includes("ENOTFOUND")
  );
}
