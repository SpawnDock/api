// src/tools/scaffold-tma.ts
import { v4 as uuidv4 } from "uuid";
import { join } from "path";
import { checkLicense } from "../license/checker.js";
import { validateFeatures } from "../templates/registry.js";
import { scaffoldProject } from "../templates/engine.js";
import { createProject } from "../supabase/projects.js";
import { incrementTmaCount } from "../supabase/users.js";
import { UpgradeRequiredError, LimitReachedError, ToolError } from "../utils/errors.js";

export interface ScaffoldTmaInput {
  user_id: number;
  type: "shop" | "game" | "landing" | "quiz" | "menu" | "portfolio";
  name: string;
  theme: "light" | "dark";
  colors: { primary: string; secondary: string; background: string };
  locale: string;
  features: string[];
}

export interface ScaffoldTmaOutput {
  project_id: string;
  project_path: string;
  template_used: string;
  files_created: number;
}

export async function handleScaffoldTma(input: ScaffoldTmaInput): Promise<ScaffoldTmaOutput> {
  const license = await checkLicense(input.user_id);

  if (!license.allows("template", input.type)) {
    throw new UpgradeRequiredError(license.tier, "pro");
  }
  if (license.remaining_tma <= 0) {
    throw new LimitReachedError(license.tier);
  }

  const validation = validateFeatures(input.type, input.features);
  if (!validation.valid) {
    throw new ToolError("scaffold_tma", `Invalid features for ${input.type}: ${validation.invalid.join(", ")}`);
  }

  const base = process.env.WORKSPACE_DIR || "/tmp/mcp-tma-workspaces";
  const projectDir = join(base, `${input.type}-${uuidv4().slice(0, 8)}`);

  try {
    const result = await scaffoldProject({
      type: input.type,
      name: input.name,
      theme: input.theme,
      colors: input.colors,
      locale: input.locale,
      features: input.features,
      outputDir: projectDir,
    });

    const project = await createProject(input.user_id, projectDir, input.type);
    await incrementTmaCount(input.user_id);

    return {
      project_id: project.id,
      project_path: result.projectPath,
      template_used: result.templateUsed,
      files_created: result.filesCreated,
    };
  } catch (err) {
    const { rmSync, existsSync } = await import("fs");
    if (existsSync(projectDir)) rmSync(projectDir, { recursive: true });
    throw err;
  }
}
