import type { Request, Response, NextFunction, Router } from "express";
import express from "express";
import Database from "better-sqlite3";
import { getUsageDbPath, isUsageRecordingEnabled } from "./db.js";

function requireOpsAuth(req: Request, res: Response, next: NextFunction): void {
  const user = process.env.OPS_USAGE_USER?.trim();
  const pass = process.env.OPS_USAGE_PASSWORD?.trim();
  if (!user || !pass) {
    res.status(503).type("text/plain").send("Usage dashboard not configured (set OPS_USAGE_USER and OPS_USAGE_PASSWORD)");
    return;
  }
  const hdr = req.headers.authorization;
  if (!hdr?.startsWith("Basic ")) {
    res.setHeader("WWW-Authenticate", 'Basic realm="spawndock-usage"');
    res.status(401).end();
    return;
  }
  const decoded = Buffer.from(hdr.slice(6), "base64").toString("utf8");
  const i = decoded.indexOf(":");
  const u = i === -1 ? decoded : decoded.slice(0, i);
  const p = i === -1 ? "" : decoded.slice(i + 1);
  if (u !== user || p !== pass) {
    res.status(401).end();
    return;
  }
  next();
}

function openReadonlyDb(): Database.Database | null {
  const path = getUsageDbPath();
  if (!path) {
    return null;
  }
  try {
    return new Database(path, { readonly: true, fileMustExist: true });
  } catch {
    return null;
  }
}

function sinceMs(hours: number): number {
  return Date.now() - hours * 60 * 60 * 1000;
}

export function buildUsageSummaryJson(hours: number): Record<string, unknown> {
  const db = openReadonlyDb();
  if (!db) {
    return {
      enabled: isUsageRecordingEnabled(),
      error: "database_unavailable",
      hours,
    };
  }
  try {
    const tsCut = sinceMs(hours);
    const byService = db
      .prepare(
        `SELECT service, COUNT(*) AS c FROM usage_events WHERE ts >= ? GROUP BY service ORDER BY c DESC`,
      )
      .all(tsCut) as { service: string; c: number }[];

    const uniqueActors = db
      .prepare(
        `SELECT actor_type AS t, COUNT(DISTINCT actor_key) AS c
         FROM usage_events WHERE ts >= ? AND actor_key IS NOT NULL AND actor_key != ''
         GROUP BY actor_type`,
      )
      .all(tsCut) as { t: string; c: number }[];

    const searchRows = db
      .prepare(
        `SELECT event_type, tier, COUNT(*) AS c FROM usage_events
         WHERE ts >= ? AND service = 'search' GROUP BY event_type, tier`,
      )
      .all(tsCut) as { event_type: string; tier: string | null; c: number }[];

    const totalEvents = db.prepare(`SELECT COUNT(*) AS c FROM usage_events WHERE ts >= ?`).get(tsCut) as {
      c: number;
    };

    const serviceMatrix = db
      .prepare(
        `SELECT actor_key, GROUP_CONCAT(DISTINCT service) AS services
         FROM usage_events WHERE ts >= ? AND actor_key IS NOT NULL AND actor_key != ''
         GROUP BY actor_key
         HAVING COUNT(DISTINCT service) > 1
         LIMIT 50`,
      )
      .all(tsCut) as { actor_key: string; services: string }[];

    return {
      enabled: true,
      hours,
      since: new Date(tsCut).toISOString(),
      totalEvents: totalEvents.c,
      byService,
      uniqueActorsByType: Object.fromEntries(uniqueActors.map((row) => [row.t || "null", row.c])),
      searchBreakdown: searchRows,
      sampleCrossServiceActors: serviceMatrix.length,
    };
  } finally {
    db.close();
  }
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function createUsageDashboardRouter(): Router {
  const r = express.Router();
  r.use(requireOpsAuth);

  r.get("/", (req, res) => {
    const hours = Math.min(168 * 4, Math.max(1, parseInt(String(req.query.hours || "24"), 10) || 24));
    const summary = buildUsageSummaryJson(hours);
    const json = escapeHtml(JSON.stringify(summary, null, 2));
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SpawnDock usage</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 1.5rem; background: #111; color: #eee; }
    h1 { font-size: 1.25rem; }
    pre { background: #1a1a1a; padding: 1rem; overflow: auto; max-width: 100%; white-space: pre-wrap; }
    a { color: #8ab4f8; }
    .muted { color: #888; font-size: 0.9rem; }
  </style>
</head>
<body>
  <h1>Usage dashboard</h1>
  <p class="muted">SQLite: <code>${escapeHtml(getUsageDbPath() || "not set")}</code></p>
  <p><a href="?hours=24">24h</a> · <a href="?hours=168">7d</a> · <a href="./api/summary?hours=24">JSON 24h</a> · <a href="./api/summary?hours=168">JSON 7d</a></p>
  <pre>${json}</pre>
</body>
</html>`;
    res.type("html").send(html);
  });

  r.get("/api/summary", (req, res) => {
    const h = Math.min(168 * 4, Math.max(1, parseInt(String(req.query.hours || "24"), 10) || 24));
    res.json(buildUsageSummaryJson(h));
  });

  return r;
}

/** 1×1 transparent GIF — public endpoint for landing page embed (optional). */
export function landingPixelHandler(req: Request, res: Response): void {
  res.setHeader("Content-Type", "image/gif");
  res.setHeader("Cache-Control", "no-store");
  const gif = Buffer.from("R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=", "base64");
  res.status(200).send(gif);
}
