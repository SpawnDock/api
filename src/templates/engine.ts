import { cpSync, readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = join(__dirname, "../../templates");

export interface ScaffoldInput {
  type: string;
  name: string;
  theme: "light" | "dark";
  colors: { primary: string; secondary: string; background: string };
  locale: string;
  features: string[];
  outputDir: string;
}

export interface ScaffoldResult {
  projectPath: string;
  templateUsed: string;
  filesCreated: number;
}

export async function scaffoldProject(input: ScaffoldInput): Promise<ScaffoldResult> {
  const scaffoldDir = join(TEMPLATES_DIR, input.type, "scaffold");
  if (!existsSync(scaffoldDir)) throw new Error(`Template not found: ${input.type}`);

  mkdirSync(input.outputDir, { recursive: true });
  cpSync(scaffoldDir, input.outputDir, { recursive: true });

  const slugName = input.name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  const replacements: Record<string, string> = {
    "{{PROJECT_NAME}}": input.name,
    "{{PROJECT_SLUG}}": slugName,
    "{{THEME_HEADER}}": input.theme === "dark" ? "#1a1a1a" : "#ffffff",
    "{{COLOR_PRIMARY}}": input.colors.primary,
    "{{COLOR_SECONDARY}}": input.colors.secondary,
    "{{COLOR_BACKGROUND}}": input.colors.background,
    "{{LOCALE}}": input.locale,
  };

  const filesCreated = substituteInDir(input.outputDir, replacements);

  // git init
  execSync("git init", { cwd: input.outputDir, stdio: "pipe" });
  execSync("git add -A", { cwd: input.outputDir, stdio: "pipe" });
  execSync('git commit -m "Initial scaffold from template"', { cwd: input.outputDir, stdio: "pipe" });

  return {
    projectPath: input.outputDir,
    templateUsed: input.type,
    filesCreated,
  };
}

function substituteInDir(dir: string, replacements: Record<string, string>): number {
  let count = 0;
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.name === ".git") continue;
    if (entry.isDirectory()) {
      count += substituteInDir(fullPath, replacements);
    } else {
      let content = readFileSync(fullPath, "utf-8");
      let changed = false;
      for (const [key, value] of Object.entries(replacements)) {
        if (content.includes(key)) {
          content = content.replaceAll(key, value);
          changed = true;
        }
      }
      if (changed) writeFileSync(fullPath, content);
      count++;
    }
  }
  return count;
}
