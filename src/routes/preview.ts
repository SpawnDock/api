// src/routes/preview.ts
import { Router } from "express";
import { randomUUID } from "node:crypto";
import type { Runtime } from "../types.js";
import { findProjectBySlug, buildLaunchUrl } from "../projects.js";
import { config } from "../config.js";

export function previewRoutes(runtime: Runtime): Router {
  const router = Router();

  router.use("/preview/:slug", (req, res) => {
    const slug = req.params.slug;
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
    const previewPath = req.originalUrl.slice(`/preview/${slug}`.length) || "/";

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
          path: previewPath + (req.url?.includes("?") ? "?" + req.url.split("?")[1] : ""),
          headers,
          ...(body.length > 0 ? { body: { encoding: "base64" as const, value: body.toString("base64") } } : {}),
        },
      }));
    });
  });

  return router;
}
