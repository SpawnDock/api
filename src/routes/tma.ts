import { Router } from "express";
import { buildLaunchUrl, resolveMiniAppProjectSlug } from "../projects.js";
import { config } from "../config.js";

export function tmaRoutes(): Router {
  const router = Router();

  router.get("/tma", (req, res) => {
    const projectSlug = resolveMiniAppProjectSlug([
      asString(req.query.tgWebAppStartParam),
      asString(req.query.project),
      asString(req.query.startapp),
    ]);

    if (projectSlug === null) {
      res.status(400).json({
        error: "missing_project",
        hint: "Use ?tgWebAppStartParam=<slug> or ?project=<slug>.",
      });
      return;
    }

    const search = req.originalUrl.includes("?")
      ? req.originalUrl.slice(req.originalUrl.indexOf("?"))
      : "";

    res.redirect(302, `${buildLaunchUrl(config.publicOrigin, projectSlug, config.previewPrefix)}${search}`);
  });

  return router;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}
