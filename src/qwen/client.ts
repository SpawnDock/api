import { SYSTEM_PROMPT } from "./prompts.js";
import { parseQwenResponse, type SearchResult } from "./parser.js";

export interface QwenOptions {
  apiUrl: string;
  timeoutMs: number;
}

export async function queryQwen(query: string, options: QwenOptions): Promise<SearchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const res = await fetch(`${options.apiUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "qwen3-coder",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: query },
        ],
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
