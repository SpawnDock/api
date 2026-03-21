// src/routes/preview.ts
import { Router } from "express";
import { randomUUID } from "node:crypto";
import type { Runtime } from "../types.js";
import { findProjectBySlug, buildLaunchUrl, parsePreviewRoute } from "../projects.js";
import { config } from "../config.js";

export function previewRoutes(runtime: Runtime): Router {
  const router = Router();

  router.use((req, res, next) => {
    const route = parsePreviewRoute(req.path, config.previewPrefix);
    if (route === null) {
      next();
      return;
    }

    const slug = route.slug;
    const project = findProjectBySlug(runtime.state, slug);
    if (!project) {
      res.status(404).json({ error: "project_not_found" });
      return;
    }

    const connection = runtime.connectionsBySlug.get(slug);
    if (!connection) {
      res.status(503).json({
        error: "preview_offline",
        launchUrl: buildLaunchUrl(config.publicOrigin, slug, config.previewPrefix),
      });
      return;
    }

    const requestId = randomUUID();
    const search = new URL(req.originalUrl, config.publicOrigin).search;
    const previewPath = search.length > 0 ? `${route.path}${search}` : route.path;

    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const timeoutId = setTimeout(() => {
        runtime.pendingResponses.delete(requestId);
        res.status(504).json({ error: "tunnel_timeout" });
      }, config.requestTimeoutMs);

      runtime.pendingResponses.set(requestId, { response: res, slug, timeoutId });

      const headers: [string, string][] = [];
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === "string") headers.push([name, value]);
        else if (Array.isArray(value)) value.forEach((v) => headers.push([name, v]));
      }

      connection.ws.send(JSON.stringify({
        type: "http-request",
        request: {
          requestId,
          method: req.method,
          path: previewPath,
          headers,
          ...(body.length > 0 ? { body: { encoding: "base64" as const, value: body.toString("base64") } } : {}),
        },
      }));
    });
  });

  return router;
}
