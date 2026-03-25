// src/bot/i18n.ts
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => s
  .replace(/&/g, "&amp;")
  .replace(/"/g, "&quot;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;");

function renderLink(url: string): string {
  return `<a href="${escAttr(url)}">${esc(url)}</a>`;
}

export function linkButtonLabels(): {
  openTma: string;
  openPreview: string;
  openTelegramLink: string;
} {
  return {
    openTma: "Open TMA",
    openPreview: "Open Preview",
    openTelegramLink: "Open Telegram Link",
  };
}

export function welcomeMessage(): string {
  return [
    "SpawnDock bot is ready.",
    "",
    "Commands:",
    "/new &lt;project title&gt; — create a project and get the spawn-dock link (or command)",
    "/launch &lt;slug&gt; — get TMA and preview links for the project",
    "/gettoken — show shared API_TOKEN for MCP and dev tunnel",
    "/help — show this help",
  ].join("\n");
}

export function getTokenMessage(token: string): string {
  if (token.length === 0) {
    return "API_TOKEN is not configured on the server.";
  }

  return [
    "Shared token for MCP and dev tunnel:",
    `<code>${esc(token)}</code>`,
    "",
    "Example:",
    "<code>export API_TOKEN=...</code>",
  ].join("\n");
}

export function unknownMessage(): string {
  return "I did not understand that command.\n\nUse /new, /launch, /gettoken, or /help.";
}

export function launchUsageMessage(): string {
  return "Use /launch &lt;slug&gt; to get the preview URL and current tunnel status.";
}

export function createdMessage(
  slug: string,
  bootstrapCmd: string,
): string {
  return [
    `Project ${esc(slug)} created.`,
    "",
    "1. Run the bootstrap command locally:",
    `<code>${esc(bootstrapCmd)}</code>`,
    "",
    "You can run this command again for the same project.",
    "",
    "2. After bootstrap, run:",
    "<code>pnpm run dev</code>",
  ].join("\n");
}

export function launchMessage(
  slug: string,
  status: "connected" | "offline",
  tmaUrl: string,
  previewUrl: string,
  telegramMiniAppUrl: string,
): string {
  const statusLabel = "Tunnel status";
  const offlineHint = "If preview is offline, run <code>npm run agent</code> in the project directory.";

  return [
    `Project <b>${esc(slug)}</b>.`,
    "",
    `${statusLabel}: <b>${esc(status)}</b>`,
    `TMA URL: ${renderLink(tmaUrl)}`,
    `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
    `Preview URL: ${renderLink(previewUrl)}`,
    "",
    offlineHint,
  ].join("\n");
}

export function ackCreatingProject(): string {
  return "Creating the project and preparing the workspace link...";
}

export function ackCheckingLaunch(): string {
  return "Checking the current project status...";
}

export function errCreateProject(): string {
  return "Could not create the project. Make sure the server is running and try again.";
}

export function errLaunchNotFound(): string {
  return "Project not found. Check the slug and try again.";
}

export function errLaunchGeneric(): string {
  return "Could not load project status. Try again later.";
}

export function previewReadyMessage(
  slug: string,
  previewUrl: string,
  telegramMiniAppUrl: string,
  tmaUrl: string,
): string {
  return [
    `Project <b>${esc(slug)}</b>: local server is connected; preview is available.`,
    "",
    `Preview URL: ${renderLink(previewUrl)}`,
    `Telegram Link: ${renderLink(telegramMiniAppUrl)}`,
    `TMA URL: ${renderLink(tmaUrl)}`,
  ].join("\n");
}
