import type { Request, Response, NextFunction } from "express";
import { hashActorValue } from "./actor.js";
import { recordUsageEvent } from "./db.js";

function clientIp(req: Request): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim().length > 0) {
    return xff.split(",")[0].trim();
  }
  return req.socket.remoteAddress?.replace(/^::ffff:/, "") || "unknown";
}

function shouldLogPath(path: string): boolean {
  if (path.startsWith("/ops/")) {
    return false;
  }
  if (path === "/health" || path === "/mcp/health") {
    return false;
  }
  return (
    path.startsWith("/api/") ||
    path === "/mcp" ||
    path.startsWith("/mcp/") ||
    path === "/sse" ||
    path === "/messages"
  );
}

function actorFromRequest(req: Request): { actorType: "api_token" | "anonymous_ip"; actorKey: string } {
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    if (token.length > 0) {
      return { actorType: "api_token", actorKey: hashActorValue(token) };
    }
  }
  return { actorType: "anonymous_ip", actorKey: hashActorValue(clientIp(req)) };
}

export function usageMcpHttpMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!shouldLogPath(req.path)) {
    next();
    return;
  }

  res.on("finish", () => {
    const { actorType, actorKey } = actorFromRequest(req);
    recordUsageEvent({
      service: "mcp",
      eventType: `http_${req.method.toLowerCase()}`,
      actorType,
      actorKey,
      status: res.statusCode,
      meta: { path: req.path },
    });
  });

  next();
}
