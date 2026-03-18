// src/docker-git/client.ts
import { execSync } from "child_process";
import { writeFileSync, existsSync, unlinkSync } from "fs";
import { join } from "path";
import { createLogger } from "../utils/logger.js";

const log = createLogger("docker-git");

export interface DockerGitOptions {
  projectPath: string;
  agent: "claude" | "codex" | "gemini" | "auto";
  prompt: string;
  playwright?: boolean;
  force?: boolean;
}

export interface DockerGitResult {
  status: "success" | "error";
  buildLog: string;
  buildPath: string;
}

export function buildCommand(options: DockerGitOptions): string {
  const parts = ["docker-git", options.projectPath];

  if (options.agent === "auto") {
    parts.push("--auto");
  } else {
    parts.push(`--auto=${options.agent}`);
  }

  if (options.playwright) {
    parts.push("--mcp-playwright");
  }

  if (options.force) {
    parts.push("--force");
  }

  return parts.join(" ");
}

export async function runDockerGit(options: DockerGitOptions): Promise<DockerGitResult> {
  const promptPath = join(options.projectPath, ".mcp-prompt.md");
  writeFileSync(promptPath, options.prompt);

  const cmd = buildCommand(options);
  log.info("Running docker-git", { cmd });

  try {
    const output = execSync(cmd, {
      timeout: 600_000,
      encoding: "utf-8",
      env: { ...process.env },
    });

    if (existsSync(promptPath)) unlinkSync(promptPath);

    return {
      status: "success",
      buildLog: output,
      buildPath: `${options.projectPath}/dist`,
    };
  } catch (err: any) {
    if (existsSync(promptPath)) unlinkSync(promptPath);
    log.error("docker-git failed", { error: err.message });
    return {
      status: "error",
      buildLog: err.stderr || err.message,
      buildPath: "",
    };
  }
}
