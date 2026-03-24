import { config } from "../config.js";
import { SYSTEM_PROMPT } from "./prompts.js";
import { parseQwenResponse, type SearchResult } from "./parser.js";

export interface QwenOptions {
  apiUrl: string;
  timeoutMs: number;
  apiKey?: string;
  model?: string;
  /** When true, `query` is already a full prompt (e.g. includes system + knowledge excerpts). */
  preformattedPrompt?: boolean;
}

export async function queryQwen(query: string, options: QwenOptions): Promise<SearchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  const resolvedApiKey = options.apiKey ?? config.hfToken;
  const resolvedModel = options.model ?? config.qwenModel;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (resolvedApiKey) {
    headers["Authorization"] = `Bearer ${resolvedApiKey}`;
  }

  const messages = options.preformattedPrompt
    ? [{ role: "user" as const, content: query }]
    : [
        { role: "system" as const, content: SYSTEM_PROMPT },
        { role: "user" as const, content: query },
      ];

  try {
    const res = await fetch(`${options.apiUrl}/v1/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: resolvedModel,
        messages,
        temperature: 0.3,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Qwen API error (${res.status}): ${text}`);
    }

    const data = await res.json() as {
      choices: [{ message: { content: string } }];
    };

    const raw = data.choices[0].message.content;
    return parseQwenResponse(raw);
  } catch (err: any) {
    if (err.name === "AbortError") {
      throw new Error("Search timeout");
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
