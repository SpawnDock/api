// src/tunnel.ts
import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import type { Runtime, SerializedHttpResponse } from "./types.js";
import { connectTunnelSession, disconnectTunnelSession, heartbeatTunnelSession } from "./projects.js";
import { saveState } from "./store.js";
import { config } from "./config.js";
import { notifyOwnerPreviewReady } from "./bot/preview-notify.js";
import { recordUsageEvent } from "./usage/db.js";
import { hashActorValue } from "./usage/actor.js";

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);
const HEARTBEAT_TIMEOUT_MS = 30_000;

export function shouldForwardTunnelResponseHeader(name: string): boolean {
  return !HOP_BY_HOP_HEADERS.has(name.toLowerCase());
}

export function attachTunnelServer(server: Server, runtime: Runtime, stateFilePath: string): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url ?? "/", config.publicOrigin);
    if (url.pathname !== config.tunnelPath) {
      socket.destroy();
      return;
    }

    const deviceToken = url.searchParams.get("token");
    const apiToken = url.searchParams.get("apiToken");
    const hasValidGlobalToken =
      config.apiToken.length > 0 &&
      typeof apiToken === "string" &&
      apiToken.length > 0 &&
      apiToken === config.apiToken;
    if (!deviceToken && !hasValidGlobalToken) {
      socket.destroy();
      return;
    }

    const protocolVersion = url.searchParams.get("protocolVersion");

    wss.handleUpgrade(request, socket, head, (ws) => {
      handleTunnelConnection(ws, deviceToken, hasValidGlobalToken, protocolVersion, runtime, stateFilePath);
    });
  });
}

function handleTunnelConnection(
  ws: WebSocket,
  deviceToken: string | null,
  hasValidGlobalToken: boolean,
  protocolVersion: string | null,
  runtime: Runtime,
  stateFilePath: string
): void {
  let sessionId: string | null = null;
  let projectSlug: string | null = null;
  let heartbeatTimeout: NodeJS.Timeout | null = null;

  const refreshHeartbeatTimeout = () => {
    if (heartbeatTimeout) {
      clearTimeout(heartbeatTimeout);
    }

    heartbeatTimeout = setTimeout(() => {
      ws.close(4002, "heartbeat_timeout");
    }, HEARTBEAT_TIMEOUT_MS);
  };

  ws.on("message", (data) => {
    let msg: any;
    try { msg = JSON.parse(data.toString()); } catch { return; }

    // First message must be "hello"
    if (!sessionId) {
      if (msg.type !== "hello" || !msg.projectSlug) {
        ws.close();
        return;
      }

      if (protocolVersion !== null && protocolVersion !== "1") {
        ws.close();
        return;
      }

      if (msg.protocolVersion !== undefined && msg.protocolVersion !== 1) {
        ws.close();
        return;
      }

      // Find device by secret unless a global API token was provided.
      const project =
        runtime.state.projects.find((entry) => entry.slug === msg.projectSlug) ?? null;
      if (!project) { ws.close(); return; }
      const device = hasValidGlobalToken
        ? runtime.state.deviceCredentials.find((d) => d.projectId === project.id && !d.revokedAt) ?? null
        : runtime.state.deviceCredentials.find((d) => d.secret === deviceToken && !d.revokedAt) ?? null;
      if (!device) { ws.close(); return; }

      const result = connectTunnelSession(runtime.state, {
        projectSlug: msg.projectSlug,
        deviceId: device.id,
        deviceSecret: device.secret,
        localOrigin: `http://127.0.0.1:${msg.port ?? 3000}`,
      });

      if ("error" in result) { ws.close(); return; }

      runtime.state = result.state;
      sessionId = result.session.id;
      projectSlug = result.project.slug;
      refreshHeartbeatTimeout();

      const previousConnection = runtime.connectionsBySlug.get(projectSlug);

      runtime.connectionsBySlug.set(projectSlug, {
        sessionId,
        projectSlug,
        deviceId: device.id,
        ws,
      });

      if (previousConnection && previousConnection.sessionId !== sessionId) {
        previousConnection.ws.close(4001, "replaced");
      }

      saveState(stateFilePath, runtime.state);

      recordUsageEvent({
        service: "tunnel",
        eventType: "tunnel_connect",
        actorType: "tunnel_client",
        actorKey: hashActorValue(`${device.id}:${result.project.slug}`),
        meta: { projectSlug: result.project.slug },
      });

      if (!previousConnection && result.project.ownerTelegramId != null) {
        void notifyOwnerPreviewReady({
          ownerTelegramId: result.project.ownerTelegramId,
          slug: result.project.slug,
        }).catch((err) => {
          console.warn("Tunnel preview notify failed:", err instanceof Error ? err.message : err);
        });
      }
      return;
    }

    // Subsequent messages
    if (msg.type === "heartbeat" && sessionId) {
      runtime.state = heartbeatTunnelSession(runtime.state, sessionId);
      refreshHeartbeatTimeout();
      return;
    }

    if (msg.type === "pong") {
      return;
    }

    if (msg.type === "error") {
      console.warn("Tunnel client error", msg);
      return;
    }

    if (msg.type === "http-response" && msg.response) {
      const resp = msg.response as SerializedHttpResponse;
      const pending = runtime.pendingResponses.get(resp.requestId);
      if (!pending) return;

      runtime.pendingResponses.delete(resp.requestId);
      clearTimeout(pending.timeoutId);

      const expressRes = pending.response;
      for (const [name, value] of resp.headers) {
        if (!shouldForwardTunnelResponseHeader(name)) {
          continue;
        }
        expressRes.setHeader(name, value);
      }
      if (resp.body) {
        const buf = resp.body.encoding === "base64"
          ? Buffer.from(resp.body.value, "base64")
          : Buffer.from(resp.body.value, "utf-8");
        expressRes.status(resp.status).send(buf);
      } else {
        expressRes.status(resp.status).end();
      }
    }
  });

  ws.on("close", () => {
    if (heartbeatTimeout) {
      clearTimeout(heartbeatTimeout);
    }

    if (sessionId && projectSlug) {
      const activeConnection = runtime.connectionsBySlug.get(projectSlug) ?? null;
      const isClosingActiveConnection = activeConnection?.sessionId === sessionId;

      if (isClosingActiveConnection) {
        runtime.connectionsBySlug.delete(projectSlug);
      }
      runtime.state = disconnectTunnelSession(runtime.state, sessionId);
      saveState(stateFilePath, runtime.state);

      if (isClosingActiveConnection) {
        for (const [reqId, pending] of runtime.pendingResponses) {
          if (pending.slug === projectSlug) {
            clearTimeout(pending.timeoutId);
            pending.response.status(503).json({ error: "tunnel_disconnected" });
            runtime.pendingResponses.delete(reqId);
          }
        }
      }
    }
  });
}
