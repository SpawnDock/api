// src/mcp.ts
import { resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { queryQwen } from "./qwen/client.js";
import { queryKnowledgeSearchHttp } from "./qwen/search-http.js";
import { config } from "./config.js";
import { getKnowledgeRootDir, searchLocalKnowledge, searchLocalKnowledgeContext } from "./local-search.js";
import { buildQwenCodePrompt, extractQwenCodeResult, queryQwenCode } from "./qwen/code.js";
import {
  runQwenSearchInContainer,
  QwenContainerError,
  createCorrelationId,
} from "./qwen/container-runner.js";
import { sanitizeSearchResultSources } from "./qwen/source-guard.js";
import type { SearchResult } from "./qwen/parser.js";

const MAX_QUERY_LENGTH = 2000;

function buildContainerEnvAllowlist(): Array<{ hostName: string; value: string }> {
  const list: Array<{ hostName: string; value: string }> = [];
  if (config.qwenCodeAuthType === "qwen-oauth") {
    list.push({ hostName: "QWEN_OAUTH", value: "true" });
  }
  for (const key of ["HF_TOKEN", "OPENAI_API_KEY", "OPENROUTER_KEY"] as const) {
    const v = process.env[key];
    if (v) list.push({ hostName: key, value: v });
  }
  if (config.qwenOauthCredsB64.length > 0) {
    list.push({ hostName: "PROD_QWEN_OAUTH_CREDS", value: config.qwenOauthCredsB64 });
    list.push({ hostName: "QWEN_OAUTH_CREDS_B64", value: config.qwenOauthCredsB64 });
  }
  return list;
}

function knowledgeHostPathAbs(): string {
  const override = config.qwenKnowledgeHostPath.trim();
  if (config.qwenMode === "container") {
    if (override.length === 0) {
      throw new Error(
        "QWEN_KNOWLEDGE_HOST_PATH must be set when QWEN_MODE=container (absolute path on the Docker host to the knowledge directory)",
      );
    }
    return resolve(override);
  }
  return override.length > 0 ? resolve(override) : getKnowledgeRootDir();
}

async function runKnowledgeSearch(query: string): Promise<SearchResult> {
  const knowledgeRoot = knowledgeHostPathAbs();
  const matches = searchLocalKnowledgeContext(query);

  if (config.qwenMode === "container") {
    const correlationId = createCorrelationId();
    try {
      const prompt = buildQwenCodePrompt(query, matches);
      const stdout = await runQwenSearchInContainer(
        {
          image: config.qwenContainerImage,
          runtime: config.qwenContainerRuntime,
          hostKnowledgePath: knowledgeRoot,
          containerCorpusPath: config.qwenContainerCorpusPath,
          prompt,
          timeoutMs: config.qwenTimeoutMs,
          maxStdoutBytes: config.qwenContainerMaxStdoutBytes,
          maxStderrBytes: config.qwenContainerMaxStderrBytes,
          envAllowlist: buildContainerEnvAllowlist(),
        },
        correlationId,
      );
      const parsed = extractQwenCodeResult(stdout);
      return sanitizeSearchResultSources(parsed, knowledgeRoot);
    } catch (err) {
      if (err instanceof QwenContainerError) throw err;
      throw new QwenContainerError(
        err instanceof Error ? err.message : String(err),
        correlationId,
      );
    }
  }

  if (config.qwenMode === "cli") {
    const parsed = await queryQwenCode(query, matches, {
      command: config.qwenCodeCommand,
      timeoutMs: config.qwenTimeoutMs,
      cwd: config.qwenCodeCwd,
      authType: config.qwenCodeAuthType,
    });
    return sanitizeSearchResultSources(parsed, knowledgeRoot);
  }

  const fullPrompt = buildQwenCodePrompt(query, matches);

  if (config.searchRestApi && !config.openrouterApiKey) {
    const parsed = await queryKnowledgeSearchHttp(fullPrompt);
    return sanitizeSearchResultSources(parsed, knowledgeRoot);
  }

  const parsed = await queryQwen(fullPrompt, {
    apiUrl: config.openrouterApiKey
      ? "https://openrouter.ai/api"
      : config.qwenApiUrl,
    apiKey: config.openrouterApiKey || undefined,
    model: config.openrouterApiKey ? config.openrouterModel : undefined,
    timeoutMs: config.qwenTimeoutMs,
    preformattedPrompt: true,
  });
  return sanitizeSearchResultSources(parsed, knowledgeRoot);
}

export function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "mcp-tma-knowledge",
    version: "1.0.0-beta.1",
  });

  server.tool(
    "search",
    "Search the TMA knowledge base for development guidance, templates, and best practices",
    {
      query: z.string(),
    },
    async ({ query }) => {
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
        const result = await runKnowledgeSearch(query);

        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          }],
        };
      } catch (err: unknown) {
        if (err instanceof QwenContainerError) {
          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify({
                error: err.message,
                correlationId: err.correlationId,
              }),
            }],
            isError: true,
          };
        }

        if (shouldUseLocalFallback(err)) {
          const fallback = searchLocalKnowledge(query);

          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify(fallback, null, 2),
            }],
          };
        }

        const message = err instanceof Error ? err.message : String(err);
        const display = message.includes("timeout")
          ? "Search timeout"
          : message.includes("Qwen API")
            ? "Knowledge service unavailable"
            : message;

        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({ error: display }),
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
    message.includes("ENOTFOUND") ||
    message.includes("Qwen Code returned empty output") ||
    message.includes("Qwen Code output is missing a final result")
  );
}
