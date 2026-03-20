// src/server.ts
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { createMcpServer } from "./mcp.js";
import { config } from "./config.js";
import { projectRoutes } from "./routes/projects.js";
import { previewRoutes } from "./routes/preview.js";
import type { Runtime } from "./types.js";

export function createApp(runtime: Runtime) {
  const app = express();
  const jsonBodyParser = express.json();

  app.use(cors());

  app.use(rateLimit({
    windowMs: 1000,
    max: config.rateLimitRps,
    standardHeaders: true,
    legacyHeaders: false,
  }));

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

  // Preview proxy — MUST be mounted WITHOUT express.json() to read raw body stream
  app.use(previewRoutes(runtime));

  // SSE endpoint for MCP clients
  const transports: Record<string, SSEServerTransport> = {};

  app.get("/sse", async (req, res) => {
    const transport = new SSEServerTransport("/messages", res);
    const sessionId = transport.sessionId;
    transports[sessionId] = transport;

    const server = createMcpServer();
    await server.connect(transport);

    res.on("close", () => {
      delete transports[sessionId];
    });
  });

  app.post("/messages", async (req, res) => {
    const sessionId = req.query.sessionId as string;
    const transport = transports[sessionId];
    if (!transport) {
      res.status(400).json({ error: "Unknown session" });
      return;
    }
    await transport.handlePostMessage(req, res);
  });

  return app;
}
