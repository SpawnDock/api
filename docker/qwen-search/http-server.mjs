#!/usr/bin/env node
/**
 * OpenAI-compatible HTTP surface for Qwen Code CLI (knowledge corpus at /corpus).
 * Used by mcp-server with QWEN_MODE=http and QWEN_API_URL=http://qwen-search:8790
 */
import http from "node:http";
import { spawn } from "node:child_process";

const PORT = parseInt(process.env.QWEN_HTTP_PORT || "8790", 10);
const TIMEOUT_MS = parseInt(process.env.QWEN_TIMEOUT_MS || "120000", 10);
const MAX_STDOUT = parseInt(process.env.QWEN_SEARCH_MAX_STDOUT || "524288", 10);
const LISTEN = process.env.QWEN_HTTP_BIND || "0.0.0.0";

function extractQwenCliResult(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) {
    throw new Error("Qwen returned empty output");
  }
  const parsed = JSON.parse(trimmed);
  if (!Array.isArray(parsed)) {
    throw new Error("Qwen output is not a JSON array");
  }
  const resultEvent = parsed.find((entry) => entry?.type === "result") ?? null;
  if (resultEvent === null || typeof resultEvent.result !== "string") {
    throw new Error("Qwen output is missing a final result event");
  }
  let text = resultEvent.result.trim();
  text = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  return text;
}

function messagesToPrompt(messages) {
  if (!Array.isArray(messages)) {
    return "";
  }
  return messages
    .map((m) => {
      const role = typeof m.role === "string" ? m.role : "user";
      const content = typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "");
      return `${role}:\n${content}`;
    })
    .join("\n\n---\n\n");
}

function runQwenPrompt(prompt) {
  return new Promise((resolve, reject) => {
    const child = spawn("qwen", ["--output-format", "json", "--prompt", prompt], {
      env: {
        ...process.env,
        QWEN_OAUTH: process.env.QWEN_OAUTH || "true",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const chunks = [];
    let stderr = "";
    let size = 0;
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      reject(new Error("Qwen search timeout"));
    }, TIMEOUT_MS);

    child.stdout?.on("data", (buf) => {
      size += buf.length;
      if (size > MAX_STDOUT) {
        clearTimeout(timer);
        try {
          child.kill("SIGKILL");
        } catch {
          /* ignore */
        }
        reject(new Error("Qwen stdout exceeded max size"));
        return;
      }
      chunks.push(buf);
    });
    child.stderr?.on("data", (buf) => {
      stderr += buf.toString();
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(stderr.trim() || `Qwen exited with status ${code}`));
        return;
      }
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
  });
}

function openAiChatCompletion(content) {
  return JSON.stringify({
    id: "qwen-search",
    object: "chat.completion",
    model: "qwen-search",
    choices: [{ message: { role: "assistant", content } }],
  });
}

async function handleRequest(req, res) {
  const url = req.url ?? "/";

  if (req.method === "GET" && url.startsWith("/health")) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ status: "ok", service: "qwen-search" }));
    return;
  }

  if (req.method === "POST" && url.startsWith("/v1/chat/completions")) {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
    }
    try {
      const json = JSON.parse(body || "{}");
      const prompt = messagesToPrompt(json.messages);
      if (!prompt.trim()) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "messages required" }));
        return;
      }
      const stdout = await runQwenPrompt(prompt);
      const assistantContent = extractQwenCliResult(stdout);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(openAiChatCompletion(assistantContent));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: message }));
    }
    return;
  }

  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "not_found" }));
}

http
  .createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
      }
      res.end(JSON.stringify({ error: message }));
    });
  })
  .listen(PORT, LISTEN, () => {
    console.error(`qwen-search HTTP listening on http://${LISTEN}:${PORT}`);
  });
