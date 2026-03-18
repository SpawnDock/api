import { readFileSync, readdirSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = join(__dirname, "../../templates");

export interface TemplateConfig {
  type: string;
  name: string;
  description: string;
  allowed_features: string[];
  default_features: string[];
}

export function getTemplate(type: string): TemplateConfig | null {
  const configPath = join(TEMPLATES_DIR, type, "template.json");
  if (!existsSync(configPath)) return null;
  return JSON.parse(readFileSync(configPath, "utf-8"));
}

export function validateFeatures(type: string, features: string[]): { valid: boolean; invalid: string[] } {
  const tpl = getTemplate(type);
  if (!tpl) return { valid: false, invalid: features };
  const invalid = features.filter(f => !tpl.allowed_features.includes(f));
  return { valid: invalid.length === 0, invalid };
}

export function listTemplates(): TemplateConfig[] {
  const dirs = readdirSync(TEMPLATES_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory());
  return dirs
    .map(d => getTemplate(d.name))
    .filter((t): t is TemplateConfig => t !== null);
}
