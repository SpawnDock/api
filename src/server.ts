// src/server.ts
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { createMcpServer } from "./mcp.js";
import { config } from "./config.js";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use(rateLimit({
    windowMs: 1000,
    max: config.rateLimitRps,
    standardHeaders: true,
    legacyHeaders: false,
  }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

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
