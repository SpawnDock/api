// src/tools/deploy-to-cf.ts
import { checkLicense } from "../license/checker.js";
import { getProject, updateProjectStatus } from "../supabase/projects.js";
import { deployToPages } from "../cloudflare/deployer.js";
import { ToolError, UpgradeRequiredError } from "../utils/errors.js";
import { getTier } from "../license/tiers.js";

export interface DeployToCfInput {
  user_id: number;
  project_id: string;
  project_name: string;
  custom_domain?: string;
}

export interface DeployToCfOutput {
  url: string;
  deployment_id: string;
}

export async function handleDeployToCf(input: DeployToCfInput): Promise<DeployToCfOutput> {
  const license = await checkLicense(input.user_id);

  if (input.custom_domain && !getTier(license.tier).customDomain) {
    throw new UpgradeRequiredError(license.tier, "business");
  }

  const project = await getProject(input.project_id);
  if (!project) throw new ToolError("deploy_to_cloudflare", "Project not found");

  try {
    const result = await deployToPages({
      projectName: input.project_name,
      buildDir: `${project.project_path}/dist`,
      customDomain: input.custom_domain,
    });

    await updateProjectStatus(input.project_id, "deployed", result.url);

    return {
      url: result.url,
      deployment_id: result.deploymentId,
    };
  } catch (err: any) {
    await updateProjectStatus(input.project_id, "failed", undefined, err.message);
    throw err;
  }
}
