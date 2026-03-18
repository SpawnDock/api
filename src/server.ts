// src/server.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { handleScaffoldTma } from "./tools/scaffold-tma.js";
import { handleInjectTon } from "./tools/inject-ton.js";
import { handleCustomizeInDocker } from "./tools/customize-in-docker.js";
import { handleDeployToCf } from "./tools/deploy-to-cf.js";
import { handleSetupBot } from "./tools/setup-bot.js";
import { ToolError, UpgradeRequiredError, LimitReachedError } from "./utils/errors.js";

export const server = new McpServer({
  name: "mcp-tma-builder",
  version: "0.1.0",
});

// Helper to wrap tool handlers with error handling
function wrapHandler<T>(fn: (args: T) => Promise<unknown>) {
  return async (args: T) => {
    try {
      const result = await fn(args);
      return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      if (err instanceof UpgradeRequiredError || err instanceof LimitReachedError || err instanceof ToolError) {
        return { content: [{ type: "text" as const, text: JSON.stringify(err.toResponse()) }], isError: true };
      }
      return { content: [{ type: "text" as const, text: JSON.stringify({ error: (err as Error).message }) }], isError: true };
    }
  };
}

// scaffold_tma
server.tool(
  "scaffold_tma",
  "Create a TMA project from a template with user parameters",
  {
    user_id: z.number(),
    type: z.enum(["shop", "game", "landing", "quiz", "menu", "portfolio"]),
    name: z.string(),
    theme: z.enum(["light", "dark"]),
    colors: z.object({ primary: z.string(), secondary: z.string(), background: z.string() }),
    locale: z.string(),
    features: z.array(z.string()),
  },
  wrapHandler(handleScaffoldTma),
);

// inject_ton
server.tool(
  "inject_ton",
  "Inject TON Connect integration into an existing TMA project",
  {
    user_id: z.number(),
    project_id: z.string(),
    features: z.array(z.enum(["wallet", "payments", "nft", "jettons"])),
    network: z.enum(["mainnet", "testnet"]),
  },
  wrapHandler(handleInjectTon),
);

// customize_in_docker
server.tool(
  "customize_in_docker",
  "Run docker-git AI agent to customize the TMA scaffold and build it",
  {
    user_id: z.number(),
    project_id: z.string(),
    agent: z.enum(["claude", "codex", "gemini", "auto"]),
    prompt: z.string(),
    playwright: z.boolean(),
  },
  wrapHandler(handleCustomizeInDocker),
);

// deploy_to_cloudflare
server.tool(
  "deploy_to_cloudflare",
  "Deploy built TMA to Cloudflare Pages",
  {
    user_id: z.number(),
    project_id: z.string(),
    project_name: z.string(),
    custom_domain: z.string().optional(),
  },
  wrapHandler(handleDeployToCf),
);

// setup_bot
server.tool(
  "setup_bot",
  "Configure a Telegram bot with WebApp menu button for the deployed TMA",
  {
    user_id: z.number(),
    project_id: z.string(),
    bot_token: z.string().optional(),
    token_ref: z.string().optional(),
    webapp_url: z.string(),
    description: z.string(),
  },
  wrapHandler(handleSetupBot),
);
