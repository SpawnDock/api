// src/routes/projects.ts
import { Router, type RequestHandler } from "express";
import type { Runtime } from "../types.js";
import { createProject, claimPairingToken, resolveProjectLaunchInfo, buildLaunchUrl } from "../projects.js";
import { saveState } from "../store.js";
import { config } from "../config.js";

export function projectRoutes(runtime: Runtime, stateFilePath: string): Router {
  const router = Router();

  // Create project
  router.post("/api/projects", (req, res) => {
    const { title, slug, templateId, ownerTelegramId } = req.body ?? {};
    if (!title || typeof title !== "string") {
      res.status(400).json({ error: "title is required" });
      return;
    }

    const result = createProject(runtime.state, {
      title,
      slug,
      templateId,
      ownerTelegramId: typeof ownerTelegramId === "number" ? ownerTelegramId : null,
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
  });

  // Claim pairing token — extracted as named function for reuse on /v1/bootstrap/claim
  const handleClaim: RequestHandler = (req, res) => {
    const { token, deviceLabel } = req.body ?? {};
    if (!token || typeof token !== "string") {
      res.status(400).json({ error: "token is required" });
      return;
    }

    const result = claimPairingToken(runtime.state, token, deviceLabel);
    if ("error" in result) {
      const statusMap: Record<string, number> = {
        TokenNotFound: 404, TokenExpired: 410, TokenAlreadyClaimed: 409, ProjectNotFound: 404,
      };
      res.status(statusMap[result.error] ?? 400).json({ error: result.error });
      return;
    }

    runtime.state = result.state;
    saveState(stateFilePath, runtime.state);

    const project = result.project;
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
    });
  };

  router.post("/api/pairing/claim", handleClaim);
  router.post("/v1/bootstrap/claim", handleClaim);

  // Get project launch info
  router.get("/api/projects/:slug/launch-url", (req, res) => {
    const info = resolveProjectLaunchInfo(runtime.state, req.params.slug, config.publicOrigin, config.previewPrefix);
    if (!info.project) {
      res.status(404).json({ error: "project_not_found" });
      return;
    }
    res.json(info);
  });

  return router;
}
