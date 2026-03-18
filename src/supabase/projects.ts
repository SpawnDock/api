// src/supabase/projects.ts
import { getSupabaseClient } from "./client.js";

export type ProjectStatus = "scaffolded" | "ton_injected" | "built" | "deployed" | "bot_configured" | "failed";

export interface ProjectRecord {
  id: string;
  user_id: number;
  status: ProjectStatus;
  template_type: string;
  project_path: string;
  deploy_url: string | null;
  bot_token_ref: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export async function createProject(userId: number, projectPath: string, templateType: string): Promise<ProjectRecord> {
  const sb = getSupabaseClient();
  const { data, error } = await sb
    .from("projects")
    .insert({ user_id: userId, status: "scaffolded", project_path: projectPath, template_type: templateType })
    .select()
    .single();
  if (error) throw new Error(`Failed to create project: ${error.message}`);
  return data as ProjectRecord;
}

export async function updateProjectStatus(
  projectId: string,
  status: ProjectStatus,
  deployUrl?: string,
  errorMessage?: string,
): Promise<void> {
  const sb = getSupabaseClient();
  const update: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
  if (deployUrl) update.deploy_url = deployUrl;
  if (errorMessage) update.error_message = errorMessage;
  const { error } = await sb.from("projects").update(update).eq("id", projectId);
  if (error) throw new Error(`Failed to update project: ${error.message}`);
}

export async function getProject(projectId: string): Promise<ProjectRecord | null> {
  const sb = getSupabaseClient();
  const { data, error } = await sb.from("projects").select("*").eq("id", projectId).single();
  if (error) return null;
  return data as ProjectRecord;
}
