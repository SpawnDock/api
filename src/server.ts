// src/server.ts
import express, { type Application } from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { createMcpServer } from "./mcp.js";
import { config } from "./config.js";
import { projectRoutes } from "./routes/projects.js";
import { previewRoutes } from "./routes/preview.js";
import { tmaRoutes } from "./routes/tma.js";
import type { Runtime } from "./types.js";

export function createApp(runtime: Runtime): Application {
  const app = express();
  const jsonBodyParser = express.json();
  const controlPlaneRateLimit = rateLimit({
    windowMs: 1000,
    max: config.rateLimitRps,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use(cors());
  app.use((req, res, next) => {
    if (
      req.path.startsWith("/api/") ||
      req.path === "/v1/bootstrap/claim" ||
      req.path.startsWith("/mcp/") ||
      req.path === "/sse" ||
      req.path === "/messages"
    ) {
      return controlPlaneRateLimit(req, res, next);
    }

    return next();
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Mount JSON parsing only for control-plane API routes.
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/") || req.path === "/v1/bootstrap/claim") {
      return jsonBodyParser(req, res, next);
    }

    return next();
  });
  app.use(projectRoutes(runtime, config.stateFile));
  app.use(tmaRoutes());

  // Preview proxy — MUST be mounted WITHOUT express.json() to read raw body stream
  app.use(previewRoutes(runtime));

  // SSE endpoint for MCP clients
  const transports: Record<string, SSEServerTransport> = {};
  const handleSse = (messagePath: string) => async (req: express.Request, res: express.Response) => {
    const transport = new SSEServerTransport(messagePath, res);
    const sessionId = transport.sessionId;
    transports[sessionId] = transport;

    const server = createMcpServer();
    await server.connect(transport);

    res.on("close", () => {
      delete transports[sessionId];
    });
  };
  const handleMessages = async (req: express.Request, res: express.Response) => {
    const sessionId = req.query.sessionId as string;
    const transport = transports[sessionId];
    if (!transport) {
      res.status(400).json({ error: "Unknown session" });
      return;
    }
    await transport.handlePostMessage(req, res);
  };

  app.get("/mcp/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.get("/mcp/sse", handleSse("/mcp/messages"));
  app.post("/mcp/messages", handleMessages);
  app.get("/sse", handleSse("/messages"));
  app.post("/messages", handleMessages);

  return app;
}
