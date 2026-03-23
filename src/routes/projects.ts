// src/routes/projects.ts
import { Router, type RequestHandler } from "express";
import type { Runtime } from "../types.js";
import { createProject, claimPairingToken, inspectPairingToken, resolveOwnedProjectLaunchInfo, buildLaunchUrl } from "../projects.js";
import { saveState } from "../store.js";
import { config } from "../config.js";
import { buildTelegramMiniAppUrl } from "../bot/links.js";

export function projectRoutes(runtime: Runtime, stateFilePath: string): Router {
  const router = Router();

  // Create project
  const handleCreateProject: RequestHandler = (req, res) => {
    if (!isAuthorizedBotRequest(req.headers)) {
      res.status(401).json({ error: "bot_unauthorized" });
      return;
    }

    const { title, slug, templateId, ownerTelegramId } = req.body ?? {};
    if (!title || typeof title !== "string") {
      res.status(400).json({ error: "title is required" });
      return;
    }

    if (typeof ownerTelegramId !== "number") {
      res.status(400).json({ error: "ownerTelegramId is required" });
      return;
    }

    const result = createProject(runtime.state, {
      title,
      slug,
      templateId,
      ownerTelegramId,
    });

    runtime.state = result.state;
    saveState(stateFilePath, runtime.state);

    res.status(201).json({
      project: result.project,
      pairingToken: { token: result.pairingToken.token, expiresAt: result.pairingToken.expiresAt },
      claimUrl: `${config.publicOrigin}/api/pairing/claim`,
      launchUrl: buildLaunchUrl(config.publicOrigin, result.project.slug, config.previewPrefix),
      tunnelPath: config.tunnelPath,
    });
  };
  router.post("/api/projects", handleCreateProject);
  router.post("/projects", handleCreateProject);

  const statusMap: Record<string, number> = {
    TokenNotFound: 404, TokenExpired: 410, TokenAlreadyClaimed: 409, ProjectNotFound: 404,
  };

  const handleInspect: RequestHandler = (req, res) => {
    const { token } = req.body ?? {};
    if (!token || typeof token !== "string") {
      res.status(400).json({ error: "token is required" });
      return;
    }

    const result = inspectPairingToken(runtime.state, token);
    if ("error" in result) {
      res.status(statusMap[result.error] ?? 400).json({ error: result.error });
      return;
    }

    res.json({
      project: result.project,
      projectId: result.project.id,
      projectSlug: result.project.slug,
      expiresAt: result.pairingToken.expiresAt,
    });
  };

  router.post("/api/pairing/inspect", handleInspect);
  router.post("/v1/bootstrap/inspect", handleInspect);

  // Claim pairing token — extracted as named function for reuse on /v1/bootstrap/claim
  const handleClaim: RequestHandler = (req, res) => {
    const { token, deviceLabel } = req.body ?? {};
    if (!token || typeof token !== "string") {
      res.status(400).json({ error: "token is required" });
      return;
    }

    const result = claimPairingToken(runtime.state, token, deviceLabel);
    if ("error" in result) {
      res.status(statusMap[result.error] ?? 400).json({ error: result.error });
      return;
    }

    runtime.state = result.state;
    saveState(stateFilePath, runtime.state);

    const project = result.project;
    const telegramMiniAppUrl = resolveTelegramMiniAppUrl(project.slug);
    res.status(201).json({
      project,
      projectId: project.id,
      projectSlug: project.slug,
      deviceCredential: { id: result.deviceCredential.id, label: result.deviceCredential.label },
      deviceSecret: result.deviceCredential.secret,
      mcpApiKey: result.mcpApiKey,
      launchUrl: buildLaunchUrl(config.publicOrigin, project.slug, config.previewPrefix),
      tunnelWsUrl: `${config.publicOrigin.replace(/^http/, "ws")}${config.tunnelPath}?token=${result.deviceCredential.secret}`,
      controlPlaneUrl: config.publicOrigin,
      localPort: config.tmaLocalPort,
      ...(telegramMiniAppUrl ? { telegramMiniAppUrl } : {}),
    });
  };

  router.post("/api/pairing/claim", handleClaim);
  const handleProjectClaim: RequestHandler = (req, res, next) => {
    const token = typeof req.body?.token === "string" ? req.body.token : null;
    if (token === null) {
      next();
      return;
    }

    const tokenRecord = runtime.state.pairingTokens.find((item) => item.token === token) ?? null;
    if (tokenRecord === null || tokenRecord.projectId !== req.params.projectId) {
      res.status(404).json({ error: "project_not_found" });
      return;
    }

    handleClaim(req, res, next);
  };
  router.post("/api/projects/:projectId/claim", handleProjectClaim);
  router.post("/projects/:projectId/claim", handleProjectClaim);
  router.post("/v1/bootstrap/claim", handleClaim);

  // Get project launch info
  router.get("/api/projects/:slug/launch-url", (req, res) => {
    if (!isAuthorizedBotRequest(req.headers)) {
      res.status(401).json({ error: "bot_unauthorized" });
      return;
    }

    const ownerTelegramId = readOwnerTelegramId(req.query.ownerTelegramId);
    if (ownerTelegramId === null) {
      res.status(400).json({ error: "ownerTelegramId is required" });
      return;
    }

    const info = resolveOwnedProjectLaunchInfo(
      runtime.state,
      req.params.slug,
      ownerTelegramId,
      config.publicOrigin,
      config.previewPrefix,
    );
    if (!info.project) {
      res.status(404).json({ error: "project_not_found" });
      return;
    }
    res.json({
      slug: info.slug,
      launchUrl: info.launchUrl,
      status: info.status,
    });
  });

  return router;
}

function isAuthorizedBotRequest(headers: Record<string, string | string[] | undefined>): boolean {
  const secret = readSecretHeader(headers.authorization) ?? readSecretHeader(headers["x-spawndock-bot-secret"]);
  return secret === config.botSecret;
}

function readSecretHeader(value: string | string[] | undefined): string | null {
  if (typeof value === "string" && value.length > 0) {
    const bearer = /^Bearer\s+(.+)$/i.exec(value);
    return bearer?.[1]?.trim() || value.trim();
  }

  if (Array.isArray(value) && value.length > 0) {
    return readSecretHeader(value[0]);
  }

  return null;
}

function readOwnerTelegramId(value: unknown): number | null {
  if (typeof value === "string" && value.length > 0) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function resolveTelegramMiniAppUrl(projectSlug: string): string | null {
  if (config.telegramBotUsername.length === 0) {
    return null;
  }

  return buildTelegramMiniAppUrl(
    config.telegramBotUsername,
    config.telegramMiniAppShortName,
    projectSlug,
  );
}
