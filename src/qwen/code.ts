import { spawn } from "node:child_process";
import { SYSTEM_PROMPT } from "./prompts.js";
import type { SearchResult } from "./parser.js";

export interface QwenCodeMatch {
  file: string;
  section: string;
  snippet: string;
}

export interface QwenCodeOptions {
  command: string;
  timeoutMs: number;
  cwd: string;
  authType?: "qwen-oauth" | "openai";
}

export async function queryQwenCode(
  query: string,
  matches: ReadonlyArray<QwenCodeMatch>,
  options: QwenCodeOptions,
): Promise<SearchResult> {
  const prompt = buildQwenCodePrompt(query, matches);
  const args = [
    "-p",
    prompt,
    "--output-format",
    "json",
  ];
  const env = {
    ...process.env,
  };

  if (options.authType === "qwen-oauth") {
    env.QWEN_OAUTH = "true";
  }

  const stdout = await runCommand(options.command, args, {
    cwd: options.cwd,
    env,
    timeoutMs: options.timeoutMs,
  });

  return extractQwenCodeResult(stdout);
}

export function buildQwenCodePrompt(
  query: string,
  matches: ReadonlyArray<QwenCodeMatch>,
): string {
  const context = matches.length > 0
    ? matches.map((match, index) =>
        [
          `Source ${index + 1}: ${match.file}`,
          `Section: ${match.section}`,
          `Snippet: ${match.snippet}`,
        ].join("\n"),
      ).join("\n\n")
    : "No local documentation matches were found.";

  return [
    SYSTEM_PROMPT,
    "",
    "You are running in headless backend mode.",
    "Base your answer strictly on the provided local knowledge excerpts when possible.",
    "Do not wrap the JSON in markdown fences.",
    "",
    "Relevant local knowledge excerpts:",
    context,
    "",
    "User query:",
    query,
  ].join("\n");
}

export function extractQwenCodeResult(stdout: string): SearchResult {
  const trimmed = stdout.trim();

  if (trimmed.length === 0) {
    throw new Error("Qwen Code returned empty output");
  }

  const parsed = JSON.parse(trimmed) as Array<Record<string, unknown>>;
  const resultEvent = parsed.find((entry) => entry["type"] === "result") ?? null;

  if (resultEvent === null || typeof resultEvent["result"] !== "string") {
    throw new Error("Qwen Code output is missing a final result");
  }

  return parseSearchResultText(resultEvent["result"]);
}

function parseSearchResultText(text: string): SearchResult {
  const trimmed = text.trim();
  const withoutCodeFence = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  const parsed = JSON.parse(withoutCodeFence) as {
    answer?: unknown;
    sources?: Array<{ file?: unknown; section?: unknown }>;
  };

  return {
    answer: typeof parsed.answer === "string" ? parsed.answer : withoutCodeFence,
    sources: Array.isArray(parsed.sources)
      ? parsed.sources.flatMap((source) =>
          typeof source?.file === "string" && typeof source?.section === "string"
            ? [{ file: source.file, section: source.section }]
            : [],
        )
      : [],
  };
}

function runCommand(
  command: string,
  args: ReadonlyArray<string>,
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    timeoutMs: number;
  },
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      cwd: options.cwd,
      env: options.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout: string[] = [];
    const stderr: string[] = [];
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Search timeout"));
    }, options.timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout.push(chunk.toString());
    });

    child.stderr.on("data", (chunk) => {
      stderr.push(chunk.toString());
    });

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });

    child.on("exit", (code) => {
      clearTimeout(timer);

      if (code !== 0) {
        reject(new Error(stderr.join("").trim() || `Qwen Code exited with status ${code}`));
        return;
      }

      resolve(stdout.join(""));
    });
  });
}
