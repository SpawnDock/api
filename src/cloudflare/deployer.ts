// src/cloudflare/deployer.ts
import { execSync } from "child_process";
import { createLogger } from "../utils/logger.js";

const log = createLogger("cloudflare");

export interface DeployOptions {
  projectName: string;
  buildDir: string;
  customDomain?: string;
}

export interface DeployResult {
  url: string;
  deploymentId: string;
}

export function buildDeployCommand(options: DeployOptions): string {
  return `wrangler pages deploy ${options.buildDir} --project-name=${options.projectName}`;
}

export async function deployToPages(options: DeployOptions): Promise<DeployResult> {
  const cmd = buildDeployCommand(options);
  log.info("Deploying to Cloudflare Pages", { projectName: options.projectName });

  try {
    const output = execSync(cmd, {
      timeout: 300_000,
      encoding: "utf-8",
      env: {
        ...process.env,
        CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
        CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
      },
    });

    const urlMatch = output.match(/https:\/\/[\w-]+\.pages\.dev/);
    const url = urlMatch ? urlMatch[0] : `https://${options.projectName}.pages.dev`;

    const idMatch = output.match(/Deployment ID:\s*([\w-]+)/i);
    const deploymentId = idMatch ? idMatch[1] : "unknown";

    return { url, deploymentId };
  } catch (err: any) {
    log.error("Deploy failed", { error: err.message });
    throw new Error(`Cloudflare deploy failed: ${err.message}`);
  }
}
