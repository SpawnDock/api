// src/qwen/container-runner.ts
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

export class QwenContainerError extends Error {
  constructor(
    message: string,
    public readonly correlationId: string,
    public readonly exitCode?: number,
  ) {
    super(message);
    this.name = "QwenContainerError";
  }
}

export interface RunQwenSearchInContainerParams {
  image: string;
  runtime: "docker" | "podman";
  hostKnowledgePath: string;
  containerCorpusPath: string;
  prompt: string;
  timeoutMs: number;
  maxStdoutBytes: number;
  maxStderrBytes: number;
  envAllowlist?: ReadonlyArray<{ hostName: string; value: string }>;
}

export function redactForLogs(text: string): string {
  return text
    .replace(/Bearer\s+[^\s"'\\]+/gi, "Bearer [REDACTED]")
    .replace(/\b(sk-[a-zA-Z0-9_-]{10,})\b/g, "[REDACTED]")
    .replace(/\b(xox[a-z]-[a-zA-Z0-9-]+)\b/g, "[REDACTED]")
    .replace(/OPENROUTER_KEY=\S+/gi, "OPENROUTER_KEY=[REDACTED]")
    .replace(/HF_TOKEN=\S+/gi, "HF_TOKEN=[REDACTED]")
    .replace(/OPENAI_API_KEY=\S+/gi, "OPENAI_API_KEY=[REDACTED]")
    .replace(/TELEGRAM_BOT_TOKEN=\S+/gi, "TELEGRAM_BOT_TOKEN=[REDACTED]")
    .replace(/PROD_QWEN_OAUTH_CREDS=\S+/gi, "PROD_QWEN_OAUTH_CREDS=[REDACTED]")
    .replace(/QWEN_OAUTH_CREDS_B64=\S+/gi, "QWEN_OAUTH_CREDS_B64=[REDACTED]");
}

export function createCorrelationId(): string {
  return randomUUID();
}

export async function runQwenSearchInContainer(
  params: RunQwenSearchInContainerParams,
  correlationId: string = createCorrelationId(),
): Promise<string> {
  const hostPath = resolve(params.hostKnowledgePath);
  const stderrChunks: Buffer[] = [];
  const stdoutChunks: Buffer[] = [];
  let stdoutBytes = 0;
  let stderrBytes = 0;
  let settled = false;

  const args = [
    "run",
    "--rm",
    "-v",
    `${hostPath}:${params.containerCorpusPath}:ro`,
  ];

  for (const entry of params.envAllowlist ?? []) {
    if (entry.value) {
      args.push("-e", `${entry.hostName}=${entry.value}`);
    }
  }

  args.push(params.image, "--term", params.prompt, "--output-format", "json");

  const runtime = params.runtime;
  const child = spawn(runtime, args, {
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });

  return new Promise((resolvePromise, rejectPromise) => {
    const fail = (msg: string, code?: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      rejectPromise(new QwenContainerError(msg, correlationId, code));
    };

    const succeed = (stdout: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise(stdout);
    };

    const timer = setTimeout(() => {
      fail("Search timeout");
    }, params.timeoutMs);

    child.stdout?.on("data", (chunk: Buffer) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > params.maxStdoutBytes) {
        fail("Qwen container stdout exceeded max size");
      } else {
        stdoutChunks.push(chunk);
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      stderrBytes += chunk.length;
      if (stderrBytes > params.maxStderrBytes) {
        fail("Qwen container stderr exceeded max size");
      } else {
        stderrChunks.push(chunk);
      }
    });

    child.on("error", (error) => {
      fail(`${runtime} failed to start: ${error.message}`);
    });

    child.on("exit", (code) => {
      if (settled) return;

      const stderrText = Buffer.concat(stderrChunks).toString("utf8");
      const stdoutText = Buffer.concat(stdoutChunks).toString("utf8");

      if (code !== 0) {
        const safeStderr = redactForLogs(stderrText).slice(0, 2000);
        const msg =
          safeStderr || `Qwen container exited with status ${code ?? "unknown"}`;
        fail(msg, code ?? undefined);
        return;
      }

      succeed(stdoutText);
    });
  });
}
