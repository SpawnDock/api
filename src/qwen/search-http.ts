// src/qwen/search-http.ts
import { config } from "../config.js";
import type { SearchResult } from "./parser.js";
import { parseQwenResponse } from "./parser.js";

/**
 * Calls the SpawnDock knowledge search REST API (POST /knowledge/api/v1/search).
 * `fullPrompt` is the preformatted prompt (same as Qwen HTTP/OpenRouter path).
 */
export async function queryKnowledgeSearchHttp(fullPrompt: string): Promise<SearchResult> {
  const base = config.searchApiBaseUrl.replace(/\/$/, "");
  const url = `${base}/knowledge/api/v1/search`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.qwenTimeoutMs);

  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  const token = config.apiToken.trim();
  if (token.length > 0) {
    headers.authorization = `Bearer ${token}`;
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: fullPrompt }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Knowledge search API error (${res.status}): ${text}`);
    }

    const data = (await res.json()) as {
      answer?: string;
      sources?: Array<{ file?: string; path?: string; section?: string; title?: string }>;
    };
    const answer = typeof data.answer === "string" ? data.answer : "";
    const sources = Array.isArray(data.sources)
      ? data.sources.map((s) => {
          const file =
            typeof s.file === "string" ? s.file : typeof s.path === "string" ? s.path : "";
          const section =
            typeof s.section === "string"
              ? s.section
              : typeof s.title === "string"
                ? s.title
                : "Reference";
          return { file, section };
        })
      : [];
    return parseQwenResponse(JSON.stringify({ answer, sources }));
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("Search timeout");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
