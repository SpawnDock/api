// src/tools/customize-in-docker.ts
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { checkLicense } from "../license/checker.js";
import { getProject, updateProjectStatus } from "../supabase/projects.js";
import { runDockerGit } from "../docker-git/client.js";
import { UpgradeRequiredError, ToolError } from "../utils/errors.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = join(__dirname, "../../templates");

export interface CustomizeInDockerInput {
  user_id: number;
  project_id: string;
  agent: "claude" | "codex" | "gemini" | "auto";
  prompt: string;
  playwright: boolean;
}

export interface CustomizeInDockerOutput {
  status: "success" | "error";
  build_log: string;
  build_path: string;
}

export async function handleCustomizeInDocker(input: CustomizeInDockerInput): Promise<CustomizeInDockerOutput> {
  const license = await checkLicense(input.user_id);

  if (input.agent !== "auto" && !license.allows("agent", input.agent)) {
    throw new UpgradeRequiredError(license.tier, "business");
  }

  const project = await getProject(input.project_id);
  if (!project) throw new ToolError("customize_in_docker", "Project not found");

  // Read the template prompt.md to prepend to user's prompt
  const promptPath = join(TEMPLATES_DIR, project.template_type, "prompt.md");
  let systemPrompt = "";
  if (existsSync(promptPath)) {
    systemPrompt = readFileSync(promptPath, "utf-8");
  }

  const fullPrompt = `${systemPrompt}\n\n## User Request\n${input.prompt}`;

  const result = await runDockerGit({
    projectPath: project.project_path,
    agent: input.agent,
    prompt: fullPrompt,
    playwright: input.playwright,
  });

  if (result.status === "success") {
    await updateProjectStatus(input.project_id, "built");
  } else {
    await updateProjectStatus(input.project_id, "failed", undefined, result.buildLog);
  }

  return {
    status: result.status,
    build_log: result.buildLog,
    build_path: result.buildPath,
  };
}
