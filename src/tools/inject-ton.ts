// src/tools/inject-ton.ts
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";
import { execSync } from "child_process";
import { checkLicense } from "../license/checker.js";
import { getProject, updateProjectStatus } from "../supabase/projects.js";
import { UpgradeRequiredError, ToolError } from "../utils/errors.js";

export interface InjectTonInput {
  user_id: number;
  project_id: string;
  features: ("wallet" | "payments" | "nft" | "jettons")[];
  network: "mainnet" | "testnet";
}

export interface InjectTonOutput {
  injected_files: string[];
  ton_manifest_url: string;
}

export async function handleInjectTon(input: InjectTonInput): Promise<InjectTonOutput> {
  const license = await checkLicense(input.user_id);

  for (const feature of input.features) {
    if (!license.allows("ton_feature", feature)) {
      throw new UpgradeRequiredError(license.tier, "business");
    }
  }

  const project = await getProject(input.project_id);
  if (!project) throw new ToolError("inject_ton", "Project not found");
  const projectPath = project.project_path;

  try {
    const injectedFiles: string[] = [];

    // Inject useTonConnect hook
    if (input.features.includes("wallet") || input.features.includes("payments")) {
      const hooksDir = join(projectPath, "src", "hooks");
      if (!existsSync(hooksDir)) {
        mkdirSync(hooksDir, { recursive: true });
      }
      const hookPath = join(hooksDir, "useTonConnect.ts");
      writeFileSync(hookPath, generateTonConnectHook(input.network));
      injectedFiles.push("src/hooks/useTonConnect.ts");
    }

    // Inject TON manifest
    const publicDir = join(projectPath, "public");
    if (!existsSync(publicDir)) {
      mkdirSync(publicDir, { recursive: true });
    }
    const manifestPath = join(publicDir, "tonconnect-manifest.json");
    writeFileSync(manifestPath, JSON.stringify({
      url: "https://placeholder.pages.dev",
      name: "TMA App",
      iconUrl: "https://placeholder.pages.dev/icon.png",
    }, null, 2));
    injectedFiles.push("public/tonconnect-manifest.json");

    // Update package.json with TON dependencies
    const pkgPath = join(projectPath, "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
    pkg.dependencies["@tonconnect/ui-react"] = "^2.0.0";
    if (input.features.includes("payments")) {
      pkg.dependencies["@ton/ton"] = "^14.0.0";
    }
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2));
    injectedFiles.push("package.json");

    // Git commit the injection
    execSync("git add -A", { cwd: projectPath, stdio: "pipe" });
    execSync('git commit -m "feat: inject TON Connect integration"', { cwd: projectPath, stdio: "pipe" });

    await updateProjectStatus(input.project_id, "ton_injected");

    return {
      injected_files: injectedFiles,
      ton_manifest_url: "public/tonconnect-manifest.json",
    };
  } catch (err) {
    // Rollback: git reset to pre-injection state
    try {
      execSync("git reset --hard HEAD", { cwd: projectPath, stdio: "pipe" });
      execSync("git clean -fd", { cwd: projectPath, stdio: "pipe" });
    } catch { /* rollback best-effort */ }
    throw err;
  }
}

function generateTonConnectHook(network: string): string {
  return `import { useTonConnectUI, useTonWallet } from "@tonconnect/ui-react";

export function useTonConnect() {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  return {
    connected: !!wallet,
    wallet,
    network: "${network}",
    connect: () => tonConnectUI.openModal(),
    disconnect: () => tonConnectUI.disconnect(),
  };
}
`;
}
