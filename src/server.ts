// src/server.ts
import express, { type Application } from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { URL } from "node:url";
import { randomUUID } from "node:crypto";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { createMcpServer } from "./mcp.js";
import { config } from "./config.js";
import { projectRoutes } from "./routes/projects.js";
import { previewRoutes } from "./routes/preview.js";
import { tmaRoutes } from "./routes/tma.js";
import { authenticateMcpRequest } from "./mcp-auth.js";
import { hashActorValue } from "./usage/actor.js";
import { createUsageDashboardRouter, landingPixelHandler } from "./usage/dashboard.js";
import { recordUsageEvent } from "./usage/db.js";
import { usageMcpHttpMiddleware } from "./usage/mcp-middleware.js";
import type { Runtime } from "./types.js";

const SSE_PADDING = `:${" ".repeat(2048)}\n\n`;
const SSE_KEEPALIVE_MS = 15_000;

class BufferedSSEServerTransport extends SSEServerTransport {
  private keepAliveTimer?: NodeJS.Timeout;

  override async start(): Promise<void> {
    const self = this as unknown as {
      _endpoint: string;
      _sessionId: string;
      _sseResponse?: express.Response;
      res: express.Response;
      onclose?: () => void;
    };

    if (self._sseResponse) {
      throw new Error("SSEServerTransport already started! If using Server class, note that connect() calls start() automatically.");
    }

    const response = self.res;
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    response.socket?.setNoDelay?.(true);
    response.flushHeaders?.();

    const endpointUrl = new URL(self._endpoint, "http://localhost");
    endpointUrl.searchParams.set("sessionId", self._sessionId);
    const relativeUrlWithSession = endpointUrl.pathname + endpointUrl.search + endpointUrl.hash;

    response.write(SSE_PADDING);
    response.write(`event: endpoint\ndata: ${relativeUrlWithSession}\n\n`);
    (response as { flush?: () => void }).flush?.();

    self._sseResponse = response;
    this.keepAliveTimer = setInterval(() => {
      if (!response.writableEnded) {
        response.write(": keepalive\n\n");
        (response as { flush?: () => void }).flush?.();
      }
    }, SSE_KEEPALIVE_MS);

    response.on("close", () => {
      if (this.keepAliveTimer) {
        clearInterval(this.keepAliveTimer);
      }
      self._sseResponse = undefined;
      self.onclose?.();
    });
  }

  override async close(): Promise<void> {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
    }

    await super.close();
  }
}

export function createApp(runtime: Runtime): Application {
  const app = express();
  app.set("trust proxy", 1);
  const jsonBodyParser = express.json();
  const controlPlaneRateLimit = rateLimit({
    windowMs: 1000,
    max: config.rateLimitRps,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use(cors());

  app.get("/ops/pixel/landing.gif", (req, res) => {
    const xff = req.headers["x-forwarded-for"];
    const rawIp =
      typeof xff === "string" && xff.trim().length > 0
        ? xff.split(",")[0].trim()
        : req.socket.remoteAddress?.replace(/^::ffff:/, "") || "unknown";
    recordUsageEvent({
      service: "landing",
      eventType: "page_view",
      actorType: "anonymous_ip",
      actorKey: hashActorValue(rawIp),
    });
    landingPixelHandler(req, res);
  });

  app.use(usageMcpHttpMiddleware);

  app.use((req, res, next) => {
    if (
      req.path.startsWith("/api/") ||
      req.path === "/projects" ||
      /^\/projects\/[^/]+\/claim$/.test(req.path) ||
      req.path === "/v1/bootstrap/claim" ||
      req.path === "/mcp" ||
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

  app.use((req, res, next) => {
    if (!isProtectedMcpPath(req.path)) {
      return next();
    }

    if (authenticateMcpRequest(runtime.state, req.headers) !== null) {
      return next();
    }

    res.setHeader("www-authenticate", 'Bearer realm="spawndock-mcp"');
    res.status(401).json({ error: "mcp_unauthorized" });
  });

  // Mount JSON parsing only for control-plane API routes.
  app.use((req, res, next) => {
    if (
      req.path.startsWith("/api/") ||
      req.path === "/projects" ||
      /^\/projects\/[^/]+\/claim$/.test(req.path) ||
      req.path === "/v1/bootstrap/claim" ||
      req.path === "/mcp" ||
      req.path === "/mcp/sse"
    ) {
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
  const streamableTransports: Record<string, StreamableHTTPServerTransport> = {};
  const handleSse = (messagePath: string) => async (req: express.Request, res: express.Response) => {
    const transport = new BufferedSSEServerTransport(messagePath, res);
    const sessionId = transport.sessionId;
    transports[sessionId] = transport;

    const server = createMcpServer();
    await server.connect(transport);

    res.on("close", () => {
      delete transports[sessionId];
    });
  };
  const handleStreamableMcp = async (req: express.Request, res: express.Response) => {
    try {
      const sessionId = readSessionIdHeader(req.headers["mcp-session-id"]);
      let transport: StreamableHTTPServerTransport | null = null;

      if (sessionId !== null) {
        transport = streamableTransports[sessionId] ?? null;

        if (transport === null) {
          res.status(404).json(jsonRpcError("Session not found"));
          return;
        }
      } else if (req.method === "GET") {
        res.status(405).end();
        return;
      } else if (req.method === "POST" && isInitializeRequest(req.body)) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (generatedSessionId) => {
            streamableTransports[generatedSessionId] = transport!;
          },
        });

        transport.onclose = () => {
          const activeSessionId = transport?.sessionId;

          if (activeSessionId) {
            delete streamableTransports[activeSessionId];
          }
        };

        const server = createMcpServer();
        await server.connect(transport);
      } else {
        res.status(400).json(jsonRpcError("No valid session ID provided"));
        return;
      }

      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error("Error handling streamable MCP request:", error);

      if (!res.headersSent) {
        res.status(500).json(jsonRpcError("Internal server error"));
      }
    }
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

  app.use("/ops/usage", createUsageDashboardRouter());

  app.all("/mcp", handleStreamableMcp);
  app.all("/mcp/sse", handleStreamableMcp);
  app.post("/mcp/messages", handleMessages);
  app.get("/sse", handleSse("/messages"));
  app.post("/messages", handleMessages);

  return app;
}

function readSessionIdHeader(header: string | string[] | undefined): string | null {
  if (typeof header === "string" && header.length > 0) {
    return header;
  }

  return null;
}

function jsonRpcError(message: string) {
  return {
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message,
    },
    id: null,
  };
}

function isProtectedMcpPath(path: string): boolean {
  return path === "/mcp" ||
    path === "/mcp/sse" ||
    path === "/mcp/messages" ||
    path === "/sse" ||
    path === "/messages";
}
